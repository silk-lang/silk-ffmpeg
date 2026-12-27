#!/usr/bin/env python3
"""Fetch the FATE samples a set of cases needs into a cache outside the repository.

    fetch_samples.py --cases cases.json --lock samples.lock.json --dest DIR
                     [--select REGEX] [--tier T] [--update-lock] [--check]

samples.lock.json (committed) maps path -> [bytes, sha256]. A file is downloaded to
a temporary name, checked against the lock, then renamed, so an interrupted run
never leaves a bad sample. With --update-lock unknown files are added to the lock.
Files already present with the right size are trusted; --check rehashes them.
"""

import argparse, hashlib, json, os, re, subprocess, sys, urllib.parse

ap = argparse.ArgumentParser()
ap.add_argument("--cases", nargs="+", required=True)
ap.add_argument("--fast")
ap.add_argument("--coverage", type=float, default=0.9)
ap.add_argument("--lock", required=True)
ap.add_argument("--dest", required=True)
ap.add_argument("--select", default="")
ap.add_argument("--tier", action="append")
ap.add_argument("--base", default="https://fate-suite.ffmpeg.org/")
ap.add_argument("--update-lock", action="store_true")
ap.add_argument("--check", action="store_true")
ap.add_argument("--parallel", type=int, default=4)
a = ap.parse_args()

lock = json.load(open(a.lock)) if os.path.exists(a.lock) else {}
fast = json.load(open(a.fast)) if a.fast else None
allowed = {p["id"] for p in fast["picks"] if p["cum_coverage"] - p["new_edges"] / fast["edges"] < a.coverage} if fast else None
want = sorted(
    {
        s
        for f in a.cases
        for c in json.load(open(f))["cases"]
        if (allowed is None or c["id"] in allowed) and re.search(a.select, c["id"]) and (not a.tier or c["tier"] in a.tier)
        for s in c["samples"]
    }
)


def digest(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        while b := f.read(1 << 20):
            h.update(b)
    return [os.path.getsize(p), h.hexdigest()]


def have(s):
    p = os.path.join(a.dest, s)
    if not os.path.exists(p):
        return False
    if s not in lock:
        return a.update_lock or None
    if os.path.getsize(p) != lock[s][0]:
        return False
    return digest(p) == lock[s] if a.check else True


unlocked = [s for s in want if s not in lock]
if unlocked and not a.update_lock:
    sys.exit(f"{len(unlocked)} samples are not in {a.lock}, first: {unlocked[0]}. Run once with --update-lock.")
todo = [s for s in want if not have(s)]
print(f"{len(want)} samples wanted, {len(todo)} to download", file=sys.stderr)
bad = []
for i in range(0, len(todo), 200):
    part = todo[i : i + 200]
    cfg = []
    for s in part:
        p = os.path.join(a.dest, s) + ".part"
        cfg.append(f'url = "{a.base}{urllib.parse.quote(s)}"\noutput = "{p}"\n')
    r = subprocess.run(
        [
            "curl",
            "-sS",
            "--fail",
            "--create-dirs",
            "--retry",
            "5",
            "--retry-all-errors",
            "-Z",
            "--parallel-max",
            str(a.parallel),
            "-K",
            "-",
        ],
        input="".join(cfg),
        text=True,
    )
    for s in part:
        p = os.path.join(a.dest, s)
        if not os.path.exists(p + ".part"):
            bad.append(s + " (download failed)")
            continue
        d = digest(p + ".part")
        if s in lock and lock[s] != d:
            bad.append(s + " (hash mismatch)")
            os.remove(p + ".part")
            continue
        os.replace(p + ".part", p)
    print(f"{min(i + 200, len(todo))}/{len(todo)}", file=sys.stderr)
if a.update_lock:
    for s in want:
        p = os.path.join(a.dest, s)
        if s not in lock and os.path.exists(p):
            lock[s] = digest(p)
    with open(a.lock, "w") as f:
        f.write("{\n" + ",\n".join(f"{json.dumps(k)}: {json.dumps(lock[k])}" for k in sorted(lock)) + "\n}\n")
print(f"{sum(lock[s][0] for s in want if s in lock)} bytes in selection", file=sys.stderr)
if bad:
    sys.exit("failed:\n" + "\n".join(bad))
