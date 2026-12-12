"""Compare the RPC checklist with a local copy of Transmission's docs/rpc-spec.md."""
import argparse
from pathlib import Path
import re
import sys

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("spec", type=Path)
args = parser.parse_args()
doc = (Path(__file__).resolve().parents[1] / "RPC_COMPATIBILITY.md").read_text(encoding="utf-8")
source = args.spec.read_text(encoding="utf-8")
sections = re.search(r"^## 3 Torrent requests\b(.*?)^## 5 Protocol versions\b", source, re.M | re.S)
if not sections:
    sys.exit("RPC spec structure changed. Check sections 3 and 4 manually.")
source = sections[1]
methods = re.findall(r"^Method name: `(\w+)`", source, re.M)
for table in re.findall(r"^\| Method name\s*\|.*\n(?:\|.*\n)+", source, re.M):
    methods.extend(re.findall(r"^\|\s*`(\w+)`", table, re.M))
tables = re.findall(r"^\| Key \|.*\n(?:\|.*\n)+", source, re.M)
rows = re.findall(r"^\| `([^`]+)` \| (\d+) \| (.*?) \|$", doc, re.M)
if not methods or not tables or len(tables) != len(rows):
    sys.exit(f"Check the spec format and field table count ({len(tables)} vs {len(rows)}).")

differences = []


def compare(name, upstream, recorded):
    if not upstream or len(recorded) != len(set(recorded)):
        differences.append(f"{name}: empty source or duplicated entries")
    for kind, keys in (("missing", set(upstream) - set(recorded)), ("obsolete", set(recorded) - set(upstream))):
        if keys:
            differences.append(f"{name} {kind}: {', '.join(sorted(keys))}")


method_section = doc.split("## 字段与用户操作")[0]
compare("methods", methods, re.findall(r"^\| `(\w+)` \|", method_section, re.M))
for table, (name, count, fields) in zip(tables, rows):
    keys = re.findall(r"^\|\s*`(\w+)`", table, re.M)
    compare(name, keys, re.findall(r"`(\w+)`", fields))
    if len(keys) != int(count):
        differences.append(f"{name}: expected {len(keys)} fields")
if differences:
    sys.exit("\n".join(differences))
print(f"Matched {len(methods)} methods and {len(tables)} field tables.")
