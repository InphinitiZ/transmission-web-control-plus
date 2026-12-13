"""Smoke test the exact files offered on the release page."""
from hashlib import sha256
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from zipfile import ZipFile


class PackageTest(unittest.TestCase):
    def test_release_and_kit_checksums(self):
        version = json.loads(Path("package.json").read_text())["version"]
        prefix = "twc-plus-" + version
        root = Path("artifacts").resolve()
        web = root / (prefix + "-web.tar.gz")
        kit = root / (prefix + "-kit.zip")
        manifest = root / (prefix + "-SHA256SUMS")
        expected = {p.name: sha256(p.read_bytes()).hexdigest() for p in (web, kit)}
        lines = manifest.read_text().splitlines()
        self.assertCountEqual(lines, [digest + "  " + name for name, digest in expected.items()])

        with tempfile.TemporaryDirectory() as tmp:
            with ZipFile(kit) as archive:
                archive.extractall(tmp)
            target = Path(tmp).resolve() / "current"
            contents = Path(tmp) / "artifacts"
            self.assertEqual((contents / web.name).read_bytes(), web.read_bytes())
            inner = contents / manifest.name
            self.assertEqual(inner.read_text().splitlines(), [expected[web.name] + "  " + web.name])
            command = ["sh", "release/install-tr-control.sh"]
            for sums in (inner, manifest):
                subprocess.run([*command, "install", "--target", target, "--package", contents / web.name,
                                "--sha256-file", sums], cwd=tmp, check=True, stdout=subprocess.DEVNULL)
                for entry in ("index.html", "index.mobile.html", "modern.html"):
                    self.assertEqual((target / entry).read_bytes(), (Path("dist") / entry).read_bytes())
            subprocess.run([*command, "rollback", "--target", target], cwd=tmp,
                           check=True, stdout=subprocess.DEVNULL)
            self.assertFalse(target.exists())


if __name__ == "__main__":
    unittest.main()
