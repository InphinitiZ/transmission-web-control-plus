import hashlib
import io
import os
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "release"))
import webui


class InstallTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve() / "Transmission test"
        self.root.mkdir()
        self.package = self.root / "local.tar.gz"
        self.make_package("one")
        self.download = self.root / "downloads" / "sample.data"
        self.download.parent.mkdir()
        self.download.write_bytes(b"unchanged")
        self.settings = self.root / "settings.json"
        self.settings.write_text("{}")

    def tearDown(self):
        self.assertEqual(self.settings.read_text(), "{}")
        self.assertEqual(self.download.read_bytes(), b"unchanged")

    def make_package(self, version, extra=None):
        with tarfile.open(self.package, "w:gz") as out:
            for name in webui.REQUIRED:
                entry = tarfile.TarInfo("web/" + name)
                entry.size = len(version)
                out.addfile(entry, io.BytesIO(version.encode()))
            if extra:
                out.addfile(extra)
        self.digest = hashlib.sha256(self.package.read_bytes()).hexdigest()

    def original(self, name):
        target = self.root / name
        (target / webui.CONFIG).parent.mkdir(parents=True)
        (target / webui.CONFIG).write_text("custom")
        (target / "index.html").write_text("original")
        (target / "theme").write_bytes(b"old")
        return target

    def run_cli(self, *args, fail=False, env=None):
        result = subprocess.run(["sh", "release/install-tr-control.sh", *args],
                                env=env, text=True, capture_output=True)
        self.assertEqual(result.returncode != 0, fail, result.stderr)

    def install(self, *args, **kwargs):
        self.run_cli("install", "--package", self.package, "--sha256", self.digest, *args, **kwargs)

    def test_missing_modern_entry_preserves_previous_install(self):
        target = self.original("web")
        before = webui.fingerprint(target)
        self.make_package('<a id="switch-modern" href="modern.html">Modern</a>')
        self.install("--target", target, fail=True)
        self.assertEqual(webui.fingerprint(target), before)

    def test_layouts_upgrade_and_restore(self):
        for name in ["web", "public_html"]:
            with self.subTest(name=name):
                parent = self.root / name
                target = self.original(name + "/" + name)
                before = webui.fingerprint(target)
                self.install("--root", parent)
                self.make_package("two")
                self.install("--root", parent)
                self.install("--target", target)
                self.assertEqual((target / "index.html").read_text(), "two")
                self.assertEqual((target / webui.CONFIG).read_text(), "custom")
                self.assertFalse((target / "theme").exists())
                self.run_cli("rollback", "--root", parent)
                self.assertEqual(webui.fingerprint(target), before)
                self.assertEqual(webui.fingerprint(parent / ("." + name + ".twc-backups/web")), before)

    def test_missing_ambiguous_and_explicit(self):
        self.install("--root", self.root, fail=True)
        self.install("--root", self.root / "missing", fail=True)
        first, second = self.original("web"), self.original("public_html")
        self.install("--root", self.root, fail=True)
        self.install("--target", self.root, fail=True)
        self.install("--target", second)
        self.assertEqual((first / "index.html").read_text(), "original")
        self.assertEqual((second / "index.html").read_text(), "one")

    def test_new_web_home(self):
        home = self.root / "independent"
        env = dict(os.environ, TRANSMISSION_WEB_HOME=str(home))
        self.install(env=env)
        self.assertTrue((home / "index.html").is_file())
        self.run_cli("rollback", env=env)
        self.assertFalse(home.exists())

    def test_checksum_file_selects_the_package_by_name(self):
        sums = self.root / "SHA256SUMS"
        target = self.root / "independent"
        web = self.digest + "  " + self.package.name + "\n"
        kit = "0" * 64 + "  local-kit.zip\n"
        for manifest in (kit + web, web + kit, web, web.replace("  ", " *")):
            with self.subTest(manifest=manifest):
                sums.write_text(manifest)
                self.run_cli("install", "--package", self.package, "--sha256-file", sums,
                             "--target", target)
                self.assertEqual((target / "index.html").read_text(), "one")

    def test_untrusted_checksum_file_leaves_live_files_unchanged(self):
        sums = self.root / "SHA256SUMS"
        target = self.original("web")
        before = webui.fingerprint(target)
        web = self.digest + "  " + self.package.name + "\n"
        for manifest in ("", web + web, web.replace("local.", "other-local."),
                         web.replace(self.digest, "xyz"), web.replace(self.digest, "0" * 64)):
            with self.subTest(manifest=manifest):
                sums.write_text(manifest)
                self.run_cli("install", "--package", self.package, "--sha256-file", sums,
                             "--target", target, fail=True)
                self.assertEqual(webui.fingerprint(target), before)
                self.assertFalse((self.root / ".web.twc-backups").exists())

    def test_bad_package_or_link_leaves_live_files(self):
        target = self.original("web")
        before = webui.fingerprint(target)
        self.package.write_bytes(b"damaged")
        self.install("--target", target, fail=True)
        self.digest = hashlib.sha256(self.package.read_bytes()).hexdigest()
        self.install("--target", target, fail=True)
        self.make_package("invalid", tarfile.TarInfo("web/../outside"))
        self.install("--target", target, fail=True)
        link = tarfile.TarInfo("web/link")
        link.type = tarfile.SYMTYPE
        link.linkname = "../outside"
        self.make_package("invalid", link)
        self.install("--target", target, fail=True)
        self.make_package("valid")
        alias = self.root / "linked"
        alias.symlink_to(target)
        self.install("--target", alias, fail=True)
        self.assertEqual(webui.fingerprint(target), before)

    def test_failed_write_and_interrupted_swap(self):
        target = self.original("web")
        before = webui.fingerprint(target)
        with patch("shutil.copyfileobj", side_effect=OSError("disk full")), self.assertRaises(OSError):
            webui.deploy(target, self.package, self.digest)
        self.assertEqual(webui.fingerprint(target), before)
        rename = Path.rename

        def interrupted(src, dest):
            if Path(src).parent.name.startswith(".twc-stage-") and dest == target:
                raise PermissionError("swap denied")
            return rename(src, dest)

        with patch.object(Path, "rename", interrupted), self.assertRaises(PermissionError):
            webui.deploy(target, self.package, self.digest)
        self.assertEqual(webui.fingerprint(target), before)

    def test_modified_initial_backup_cannot_replace_live_ui(self):
        target = self.original("web")
        self.install("--target", target)
        before = webui.fingerprint(target)
        (self.root / ".web.twc-backups/web/index.html").write_text("changed")
        self.run_cli("rollback", "--target", target, fail=True)
        self.assertEqual(webui.fingerprint(target), before)


if __name__ == "__main__":
    unittest.main()
