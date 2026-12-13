"""Local Web UI installation for Transmission Web Control Plus. Python 3.9+."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sys
import tarfile
import tempfile

CONFIG = Path("tr-web-control/config.js")
REQUIRED = ("index.html", "index.mobile.html", "LICENSE", str(CONFIG),
            "tr-web-control/script/min/system.min.js",
            "tr-web-control/script/min/system.mobile.min.js",
            "tr-web-control/script/min/transmission.min.js",
            "tr-web-control/script/min/transmission.torrents.min.js")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def target_path(target, root):
    if root:
        candidates = [root / name for name in ("web", "public_html")
                      if os.path.lexists(root / name)]
        require(len(candidates) == 1, "Expected one web or public_html directory. Specify --target.")
        target = candidates[0]
        require(target.is_dir(), "Web directory missing")
    elif target is None:
        home = os.getenv("TRANSMISSION_WEB_HOME")
        require(home, "Specify --target, --root or TRANSMISSION_WEB_HOME")
        target = Path(home)
    require(target.is_absolute() and target.name and ".." not in target.parts,
            "Use an absolute Web directory path")
    require(not target.is_symlink() and target.parent.is_dir(), "Invalid Web directory or parent")
    target = target.parent.resolve() / target.name
    if target.exists():
        require(target.is_dir() and not os.path.ismount(target), "Cannot replace a mounted directory")
        require(not any((target / name).exists() for name in
                        ("settings.json", "torrents", "resume", ".git", "downloads")),
                "Refusing to replace a data, settings or repository directory")
        require(not any(target.iterdir()) or (target / "index.html").is_file(),
                "Expected a Web directory with index.html or an empty directory")
    return target


def fingerprint(directory):
    result = {}
    for path in directory.rglob("*"):
        require(not path.is_symlink() and (path.is_dir() or path.is_file()),
                "Only regular Web files and directories are supported")
        key = str(path.relative_to(directory))
        result[key] = hashlib.sha256(path.read_bytes()).hexdigest() if path.is_file() else None
    return result


def package_digest(package, manifest):
    matches = []
    for line in manifest.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        match = re.fullmatch(r"([0-9a-fA-F]{64}) [ *](.+)", line)
        require(match, "Invalid SHA256SUMS entry")
        if match[2] == package.name:
            matches.append(match[1])
    require(len(matches) == 1, "Expected exactly one checksum for " + package.name)
    return matches[0]


def unpack(package, expected, stage):
    # Hash and parse the very same bytes. Never use archive permissions or links.
    import io
    raw = package.read_bytes()
    require(hashlib.sha256(raw).hexdigest() == expected.lower(), "SHA-256 mismatch")
    stage.mkdir(mode=0o755)
    total = 0
    with tarfile.open(fileobj=io.BytesIO(raw), mode="r:gz") as archive:
        for item in archive:
            parts = Path(item.name).parts
            require(parts and parts[0] == "web" and ".." not in parts and
                    (item.isfile() or item.isdir()), "Invalid member in Web package")
            dest = stage.joinpath(*parts[1:])
            if item.isdir():
                dest.mkdir(parents=True, exist_ok=True)
                continue
            total += item.size
            require(0 <= item.size and total <= 128 * 1024 * 1024, "Invalid Web package size")
            dest.parent.mkdir(parents=True, exist_ok=True)
            with archive.extractfile(item) as source, dest.open("xb") as output:
                shutil.copyfileobj(source, output)
            dest.chmod(0o644)
    # Keep classic-only packages installable and reject incomplete dual-UI archives.
    required = REQUIRED
    if (stage / "modern.html").exists() or any(
            (stage / name).is_file() and b'switch-modern' in (stage / name).read_bytes()
            for name in ("index.html", "index.mobile.html")):
        required += ("modern.html", "tr-web-control/script/ui-switch.js")
    for name in required:
        path = stage / name
        require(path.is_file() and path.stat().st_size, "Incomplete Web package: " + name)
    for folder in [stage, *stage.rglob("*")]:
        if folder.is_dir():
            folder.chmod(0o755)


def backup(target, state, work):
    if not state.exists():
        original = work / "initial"
        original.mkdir(mode=0o700)
        hashes = None
        if target.exists():
            hashes = fingerprint(target)
            shutil.copytree(target, original / "web")
            require(fingerprint(original / "web") == hashes, "Backup verification failed")
        (original / "files.json").write_text(json.dumps(hashes))
        original.rename(state)
    require(not state.is_symlink() and state.is_dir(), "Invalid backup directory")
    hashes = json.loads((state / "files.json").read_text())
    if hashes is not None:
        saved = state / "web"
        require(not saved.is_symlink() and saved.is_dir() and fingerprint(saved) == hashes,
                "Initial backup has changed")
    return hashes


def replace(target, stage, state):
    # A same-filesystem rename allows restoration if the second rename fails.
    previous = None
    if target.exists():
        previous = Path(tempfile.mkdtemp(prefix="before-", dir=state)) / "web"
        target.rename(previous)
    try:
        if stage is not None:
            stage.rename(target)
    except BaseException:
        if previous is not None:
            previous.rename(target)
        raise
    if previous is not None:
        print("Saved previous Web files in", previous)


def deploy(target, package=None, sha256=None):
    state = target.with_name("." + target.name + ".twc-backups")
    require(not state.is_symlink(), "Refusing a linked backup directory")
    if not package:
        require(state.is_dir(), "No initial backup for this Web directory")
    with tempfile.TemporaryDirectory(prefix=".twc-stage-", dir=target.parent) as tmp:
        work = Path(tmp)
        stage = work / "web"
        if package:
            unpack(package, sha256, stage)
        if target.exists():
            fingerprint(target)
        hashes = backup(target, state, work)
        if package:
            # Preserve site preferences across upgrades, including older TWC installs.
            if (target / CONFIG).is_file():
                shutil.copyfile(target / CONFIG, stage / CONFIG)
        elif hashes is None:
            stage = None  # TRANSMISSION_WEB_HOME did not exist before first install.
        else:
            shutil.copytree(state / "web", stage)
            require(fingerprint(stage) == hashes, "Restored files do not match initial backup")
        replace(target, stage, state)
    print("Installed" if package else "Restored initial state of", target)
    print("Initial backup and history:", state)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    for action in ["install", "rollback"]:
        command = commands.add_parser(action)
        group = command.add_mutually_exclusive_group()
        group.add_argument("--target", type=Path, help="absolute Web directory")
        group.add_argument("--root", type=Path, help="parent containing web or public_html")
        if action == "install":
            command.add_argument("--package", type=Path, required=True)
            checksum = command.add_mutually_exclusive_group(required=True)
            checksum.add_argument("--sha256", help="trusted SHA-256 hex digest")
            checksum.add_argument("--sha256-file", type=Path, help="trusted SHA256SUMS file")
    args = parser.parse_args()
    target = target_path(args.target, args.root)
    if args.command == "install":
        digest = package_digest(args.package, args.sha256_file) if args.sha256_file else args.sha256
        deploy(target, args.package, digest)
    else:
        deploy(target)


if __name__ == "__main__":
    try:
        main()
    except (OSError, EOFError, ValueError, tarfile.TarError) as error:
        sys.exit("Web installation stopped: " + str(error))
