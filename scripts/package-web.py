"""Package the checked dist/ tree with stable metadata, without macOS extended attributes."""
import gzip
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tarfile
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


def package(root, archive, mtime):
    if not all((root / name).is_file() for name in (
            "index.html", "index.mobile.html", "modern.html", "tr-web-control/script/ui-switch.js")):
        raise ValueError("Build dist/ first")
    with tempfile.TemporaryDirectory(dir=archive.parent) as work:
        temp = Path(work) / archive.name
        with temp.open("wb") as raw, gzip.GzipFile(fileobj=raw, filename="", mode="wb", mtime=0) as zipped:
            with tarfile.open(mode="w|", fileobj=zipped, format=tarfile.PAX_FORMAT) as output:
                for path in [root, *sorted(root.rglob("*"))]:
                    if path.is_symlink() or not (path.is_file() or path.is_dir()):
                        raise ValueError("Unexpected file in dist/")
                    entry = tarfile.TarInfo(str(Path("web") / path.relative_to(root)))
                    entry.mtime = mtime
                    if path.is_dir():
                        entry.type = tarfile.DIRTYPE
                        entry.mode = 0o755
                        output.addfile(entry)
                    else:
                        entry.size = path.stat().st_size
                        entry.mode = 0o644
                        with path.open("rb") as data:
                            output.addfile(entry, data)
        temp.replace(archive)


if __name__ == "__main__":
    base = Path(__file__).resolve().parent.parent
    version = json.loads((base / "package.json").read_text())["version"]
    prefix = "twc-plus-" + version
    artifacts = base / "artifacts"
    artifacts.mkdir(exist_ok=True)
    archive = artifacts / (prefix + "-web.tar.gz")
    epoch = os.getenv("SOURCE_DATE_EPOCH") or subprocess.check_output(
        ["git", "log", "-1", "--format=%ct"], cwd=base)
    package(base / "dist", archive, int(epoch))
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    checksum = digest + "  " + archive.name + "\n"
    manifest = artifacts / (prefix + "-SHA256SUMS")

    # The portable kit can be unpacked and used without a source checkout.
    kit = artifacts / (prefix + "-kit.zip")
    with ZipFile(kit, "w") as output:
        for path in (archive, manifest, base / "LICENSE",
                     base / "release/INSTALL.md", base / "release/install-tr-control.sh",
                     base / "release/webui.py"):
            entry = ZipInfo(path.relative_to(base).as_posix())
            entry.external_attr = 0o100644 << 16
            # The kit can verify its contents, but cannot contain its own digest.
            data = checksum.encode() if path == manifest else path.read_bytes()
            output.writestr(entry, data, compress_type=ZIP_DEFLATED)
    kit_digest = hashlib.sha256(kit.read_bytes()).hexdigest()
    published = kit_digest + "  " + kit.name + "\n" + checksum
    manifest.write_text(published, encoding="utf-8")
    print(published, end="")
