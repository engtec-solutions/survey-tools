#!/usr/bin/env python3
"""Writes THIRD-PARTY-NOTICES.md from the locked dependencies.

Stops if a crate has a licence that is not on the list below. Usage: python3 tools/notices.py
"""

import json
import pathlib
import re
import subprocess

ROOT = pathlib.Path(__file__).resolve().parent.parent
PERMISSIVE = {"MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "Zlib", "Unicode-3.0",
              "Unlicense", "BlueOak-1.0.0", "Apache-2.0 WITH LLVM-exception"}


def cargo(*args):
    return subprocess.run(["cargo", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout


def crates(*args):
    lines = cargo("tree", "--locked", "--prefix", "none", "-f", "{p}", *args).splitlines()
    return {tuple(re.match(r"(\S+) v(\S+)", line).groups()) for line in lines if line} - OWN


def permitted(licence):
    """Every part joined by AND needs one permissive choice."""
    parts = licence.replace("/", " OR ").split(" AND ")
    return all(any(c.strip(" ()") in PERMISSIVE for c in p.split(" OR ")) for p in parts)


def licence_text(package):
    """The MIT text if the crate offers it, otherwise the first licence file."""
    folder = pathlib.Path(package["manifest_path"]).parent
    files = sorted(f for f in folder.iterdir() if re.match(r"(?i)licen[sc]e", f.name) and f.is_file())
    files.sort(key=lambda f: "mit" not in f.name.lower())
    return "\n".join(line.rstrip() for line in files[0].read_text().strip().splitlines()) if files else None


metadata = json.loads(cargo("metadata", "--locked", "--format-version", "1"))
packages = {(p["name"], p["version"]): p for p in metadata["packages"]}
OWN = {k for k, p in packages.items() if p["id"] in metadata["workspace_members"]}
shipped = crates("-p", "traverse-wasm", "--target", "wasm32-unknown-unknown", "-e", "normal,no-proc-macro")
other = crates("--workspace", "--target", "all", "-e", "normal,build,dev") - shipped

for key in sorted(shipped | other):
    if not permitted(packages[key]["license"] or ""):
        raise SystemExit(f"{key[0]} {key[1]}: check the licence {packages[key]['license']}")


def table(keys):
    rows = [f"| {n} | {v} | {packages[n, v]['license'].replace('/', ' OR ')} |" for n, v in sorted(keys)]
    return "\n".join(["| Crate | Version | Licence |", "| --- | --- | --- |", *rows])


texts = {}
for key in sorted(shipped):
    texts.setdefault(licence_text(packages[key]), []).append(key[0])
missing = texts.pop(None, [])
sections = [f"### {', '.join(names)}\n\n```text\n{text}\n```" for text, names in texts.items()]
if missing:
    sections.append(f"These crates do not include a licence file. The table gives their licence: {', '.join(missing)}.")

(ROOT / "THIRD-PARTY-NOTICES.md").write_text(f"""# Third-party notices

The calculator uses the open-source crates below. `tools/notices.py` writes this file.
The published calculator also contains parts of the Rust standard library (MIT OR Apache-2.0).

## In the published calculator

{table(shipped)}

## Used only to build or test

These crates are not in the published calculator.

{table(other)}

## Licence texts of the crates in the published calculator

{(chr(10) * 2).join(sections)}
""")
print(f"{len(shipped)} crates are in the calculator and {len(other)} are used to build or test.")
print("No licence file:", ", ".join(missing) or "none")
