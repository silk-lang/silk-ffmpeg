#!/usr/bin/env python3
"""scaffold.py [--check | --status]

Reads layout.json, the map of all packages, and writes what follows from it:

- for a package that does not exist yet its silk.toml and a src/lib.silk without components,
- packages/all_lgpl and packages/all_gpl, which link every component of a licence,
- the members in silk.work.toml, docs/PACKAGES.md, and the imports with which tests/conformance runs the tests of all packages.

It never changes a package that exists, and nothing that it writes depends on what is ported: porting a package changes only files of
that package, so two people who port two packages have no conflict. With --check it only says what is out of date. With --status it
lists the packages that have code.
"""

import collections, json, os, re, sys

root = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../.."))
layout = json.load(open(os.path.join(root, "tools/scaffold/layout.json")))
work = {w["id"]: w for w in json.load(open(os.path.join(root, "docs/inventory/work.json")))}
components = [l.rstrip("\n").split("\t") for l in open(os.path.join(root, "docs/inventory/components.tsv"))][1:]
MARK = "Not ported yet."
stale = []


def write(path, text, keep=False):
    full = os.path.join(root, path)
    old = open(full).read() if os.path.exists(full) else None
    if old == text or (keep and old is not None):
        return
    stale.append(path)
    if len(sys.argv) == 1:
        os.makedirs(os.path.dirname(full), exist_ok=True)
        open(full, "w").write(text)


def manifest(name, directory, depends_on):
    paths = {p["name"]: p["directory"] for p in layout} | {"av_all": "packages/all_lgpl"}
    lines = [f'{d} = {{ path = "{os.path.relpath(paths[d], directory)}" }}' for d in sorted(depends_on)]
    return f'[package]\nname = "{name}"\n' + ("\n[dependencies]\n" + "\n".join(lines) + "\n" if lines else "")


def has_components(p):
    return re.match(r"packages/(codecs|formats|filters|net|gpl|bsf|cbs)\b|packages/core/(codec|demux|mux|protocols|tags)$|packages/cli/lavfi$", p["directory"]) is not None


def is_stub(p):
    path = os.path.join(root, p["directory"], "src")
    if not os.path.exists(path):
        return True
    return os.listdir(path) == ["lib.silk"] and MARK in open(os.path.join(path, "lib.silk")).read()


for p in layout:
    titles = [work[w]["title"] for w in p["work"]] or [p["note"]]
    text = f"//! {MARK} " + "; ".join(titles) + ".\n"
    if has_components(p):
        text += "import av_core { ComponentSet }\n\npub const fn components() -> ComponentSet { return {} }\n"
    needs = p["depends_on"] if not has_components(p) else sorted({*p["depends_on"], "av_core"})
    write(p["directory"] + "/silk.toml", manifest(p["name"], p["directory"], needs), keep=True)
    write(p["directory"] + "/src/lib.silk", text, keep=True)

for name, directory, licences, about in (
    ("av_all", "packages/all_lgpl", ("LGPL", "BSD-2-Clause"), "Every component under the LGPL or a freer licence."),
    (
        "av_all_gpl",
        "packages/all_gpl",
        ("GPL",),
        "The components under the GPL. A program that links them is under the GPL as a whole.",
    ),
):
    members = sorted(p["name"] for p in layout if has_components(p) and p["licence"] in licences)
    write(f"{directory}/silk.toml", manifest(name, directory, ["av_core", *members]))
    sets = "".join(f"  {m}.components(),\n" for m in members)
    text = f"//! {about} Written by tools/scaffold/scaffold.py.\nimport av_core {{ ComponentSet }}\n"
    text += "".join(f"import {m}\n" for m in members)
    text += f"\nconst SETS: [{len(members)}]ComponentSet = {{\n{sets}}}\n\npub const fn all() -> &'static [ComponentSet] {{ return SETS[..] }}\n"
    write(f"{directory}/src/lib.silk", text)


# The tests of all packages run in one program. Those under the GPL have their own, so that nothing else depends on them.
tested = [p for p in layout if p["licence"] != "GPL"]
write("tests/conformance/silk.toml", manifest("conformance", "tests/conformance", ["av_all", *(p["name"] for p in tested)]))
write(
    "tests/conformance/src/packages.silk",
    "//! Brings the tests of all packages into this program. Written by tools/scaffold/scaffold.py.\n"
    + "".join(f"import {n}\n" for n in sorted(p["name"] for p in tested)),
)

members = {p["name"]: p["directory"] for p in layout} | {
    "av_all": "packages/all_lgpl", "av_all_gpl": "packages/all_gpl", "ffmpeg": "apps/ffmpeg", "ffprobe": "apps/ffprobe", "seek": "apps/seek", "player": "apps/player", "npm": "apps/npm", "web": "apps/web", "conformance": "tests/conformance",
}  # fmt: skip
write(
    "silk.work.toml",
    "version = 1\n\n# Written by tools/scaffold/scaffold.py.\n[members]\n"
    + "".join(f'{n} = "{d}"\n' for n, d in sorted(members.items(), key=lambda m: m[1]))
    + '\n[defaults]\nbuild = ["ffmpeg:build", "ffprobe:build", "seek:build", "player:build", "npm:build", "web:build"]\ntest = ["av_all_gpl:test", "av_native:test", "conformance:test"]\n',
)

later = collections.Counter(c[4] for c in components if c[2] == "4")
table = ["# Packages", "", f"All {len(layout)} packages, written by `tools/scaffold/scaffold.py`. `python3 -I tools/scaffold/scaffold.py --status` lists those that have",
         "code. The numbers of lines are those of the C source that belongs to a package, and `docs/inventory/work.json` lists its files.",
         "\"Legacy\" is the number of components of tier 4 in a package of an earlier tier: leave them for the end.", "",
         "| Package | Directory | Tier | Licence | C lines | Work items | Legacy |", "| - | - | - | - | -: | - | -: |"]  # fmt: skip
for p in sorted(layout, key=lambda p: (p["tier"], p["directory"])):
    items = ", ".join(p["work"]) or p["note"]
    legacy = later[p["name"]] if p["tier"] != 4 else ""
    table.append(f"| {p['name']} | {p['directory']} | {p['tier']} | {p['licence']} | {p['lines'] or ''} | {items} | {legacy or ''} |")
write("docs/PACKAGES.md", "\n".join(table) + "\n")

if "--status" in sys.argv:
    print("\n".join(p["name"] for p in layout if not is_stub(p)))
    sys.exit(0)
for path in stale:
    print(("out of date: " if "--check" in sys.argv else "wrote ") + path)
sys.exit(1 if stale and "--check" in sys.argv else 0)
