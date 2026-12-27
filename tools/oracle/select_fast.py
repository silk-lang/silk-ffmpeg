#!/usr/bin/env python3
"""Choose a small default set of cases by measured coverage of the reference decoder.

    select_fast.py --cases cases.json --results ref.jsonl --cov-build DIR --work DIR --out fast.json [run_cases options after --]

Runs every case once on a build instrumented with clang inline-8bit-counters
(cov/covrt.c), then greedily picks the case with the most new covered edges per
millisecond of reference run time. fast.json lists the picks in order with the
cumulative coverage and cost, so any prefix is a valid set.
"""

import argparse, json, os, re, subprocess, sys

sys.set_int_max_str_digits(0)
import concurrent.futures as cf

ap = argparse.ArgumentParser()
for o in ("cases", "results", "cov-build", "work", "out", "runner", "src", "samples", "gen", "seek"):
    ap.add_argument("--" + o, required=True)
ap.add_argument("--reuse", action="store_true")
ap.add_argument("--overhead", type=float, default=15, help="fixed ms charged per case")
ap.add_argument("-j", type=int, default=2)
a = ap.parse_args()
cov = os.path.abspath(a.work)
os.makedirs(cov, exist_ok=True)
cases = {c["id"]: c for c in json.load(open(a.cases))["cases"]}
ms = {r["id"]: r["ms"] for r in map(json.loads, open(a.results)) if r["status"] == "pass"}
if not a.reuse:

    def one(i):
        env = dict(os.environ, COV_OUT=f"{cov}/{i}")
        for t in ("ffmpeg", "ffprobe"):
            if os.path.exists(f"{cov}/{i}.{t}"):
                os.remove(f"{cov}/{i}.{t}")
        b = os.path.abspath(a.cov_build)
        return i, subprocess.run(
            [
                sys.executable,
                "-I",
                a.runner,
                "--cases",
                a.cases,
                "--src",
                a.src,
                "--samples",
                a.samples,
                "--gen",
                a.gen,
                "--seek",
                a.seek,
                "--ffmpeg",
                b + "/ffmpeg",
                "--ffprobe",
                b + "/ffprobe",
                "--select",
                "^" + re.escape(i) + "$",
                "-j1",
            ],
            env=env,
            stdout=subprocess.PIPE,
            text=True,
        )

    with cf.ThreadPoolExecutor(a.j) as ex:
        bad = [(i, p.stdout[-300:]) for i, p in ex.map(one, ms) if p.returncode]
    json.dump(bad, open(cov + "/../cov-failures.json", "w"), indent=1)
    print(len(bad), "cases fail on the instrumented build", file=sys.stderr)
# One big integer per case, one bit per edge. A case that starts a program several
# times appends several records of the same length, so OR them together.
TO_BIT = bytes([48] + [49] * 255)


def edges(prog):
    p = cov + "/../edges." + prog
    if os.path.exists(p):
        os.remove(p)
    subprocess.run(
        [f"{a.cov_build}/{prog}", "-version"], env=dict(os.environ, COV_OUT=cov + "/../edges"), stdout=subprocess.DEVNULL
    )
    return os.path.getsize(p)


size, masks = {t: edges(t) for t in ("ffmpeg", "ffprobe")}, {}
for i in ms:
    m, shift = 0, 0
    for t, n in size.items():
        p = f"{cov}/{i}.{t}"
        if os.path.exists(p):
            d = open(p, "rb").read().translate(TO_BIT)
            for k in range(0, len(d), n):
                m |= int(d[k : k + n], 2) << shift
        shift += n
    masks[i] = m
total = 0
for m in masks.values():
    total |= m
full = total.bit_count()
got, picks, spent, left = 0, [], 0.0, dict(masks)
while left:
    best = max(left, key=lambda i: ((left[i] & ~got).bit_count() / (ms[i] + a.overhead), i))
    new = (left.pop(best) & ~got).bit_count()
    if not new:
        break
    got |= masks[best]
    spent += ms[best] + a.overhead
    picks.append(
        {
            "id": best,
            "new_edges": new,
            "ms": ms[best],
            "cum_ms": round(spent),
            "cum_coverage": round(got.bit_count() / full, 5),
            "bytes": cases[best]["bytes"],
        }
    )
    left = {i: m for i, m in left.items() if m & ~got}
json.dump({"edges": full, "all_cases_ms": round(sum(ms.values())), "picks": picks}, open(a.out, "w"), indent=0)
for t in (0.8, 0.9, 0.95, 0.98, 0.99, 1):
    k = next(n for n, p in enumerate(picks, 1) if p["cum_coverage"] >= t)
    print(f"{t:.0%}: {k} cases, {picks[k-1]['cum_ms']} ms, {sum(p['bytes'] for p in picks[:k])/1e6:.1f} MB")
