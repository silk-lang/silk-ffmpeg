#!/usr/bin/env python3
"""AV1 pixel references that FATE lacks (FFmpeg's own av1 decoder is hwaccel only).

    gen_av1_cases.py --ffmpeg FFMPEG_WITH_DAV1D_AND_LIBAOM --samples DIR --aom DIR --out cases-av1.json --refs refs-extra

A reference is written only if libdav1d and libaom produce identical framemd5
output. When DIR(aom) holds libaom's published NAME.md5, the frame hashes must
match those as well. Sample files are the ones cases.json already fetches.
"""

import argparse, glob, hashlib, json, os, re, subprocess, sys

ap = argparse.ArgumentParser()
for o in ("ffmpeg", "samples", "aom", "out", "refs"):
    ap.add_argument("--" + o, required=True)
a = ap.parse_args()
cases, notes = [], []
os.makedirs(a.refs + "/av1", exist_ok=True)


def decode(dec, path):
    p = subprocess.run(
        [
            a.ffmpeg,
            "-v",
            "error",
            "-nostdin",
            "-threads",
            "1",
            "-c:v",
            dec,
            "-i",
            path,
            "-fps_mode",
            "passthrough",
            "-noautoscale",
            "-bitexact",
            "-f",
            "framemd5",
            "-",
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    return p.stdout if p.returncode == 0 else None


files = sorted(
    glob.glob(a.samples + "/av1-test-vectors/*.ivf") + glob.glob(a.samples + "/av1/*.ivf") + glob.glob(a.samples + "/av1/*.obu")
)
for f in files:
    rel = os.path.relpath(f, a.samples)
    name = os.path.basename(f).rsplit(".", 1)[0]
    x, y = decode("libdav1d", f), decode("libaom-av1", f)
    if x is None or y is None or x != y:
        notes.append(f"{rel}: no reference, " + ("a decoder failed" if None in (x, y) else "libdav1d and libaom differ"))
        continue
    md5 = [l.split(b",")[-1].strip().decode() for l in x.splitlines() if l and not l.startswith(b"#")]
    pub = glob.glob(f"{a.aom}/{name}.*.md5")
    agree = "not published here"
    if pub:
        want = [l.split()[0] for l in open(pub[0])]
        n = min(len(want), len(md5))
        if want[:n] != md5[:n]:
            notes.append(f"{rel}: differs from libaom's published md5")
            continue
        agree = f"{n} of {len(want)} published frames match"
    ref = f"av1/{name}"
    open(f"{a.refs}/{ref}", "wb").write(x)
    cases.append(
        {
            "id": f"av1-pixels-{name}",
            "tier": "1",
            "verb": "framemd5",
            "requires": [
                "AV1_DECODER",
                ("OBU" if f.endswith("obu") else "IVF") + "_DEMUXER",
                "AV1_PARSER",
                "FILE_PROTOCOL",
                "PIPE_PROTOCOL",
                "RAWVIDEO_ENCODER",
                "FRAMEMD5_MUXER",
            ],
            "samples": [rel],
            "bytes": os.path.getsize(f),
            "generated": [],
            "origin": "libdav1d == libaom; " + agree,
            "steps": [
                {
                    "op": "ffmpeg",
                    "args": [
                        "-nostdin",
                        "-nostats",
                        "-threads",
                        "1",
                        "-c:v",
                        "av1",
                        "-i",
                        "{samples}/" + rel,
                        "-fps_mode",
                        "passthrough",
                        "-noautoscale",
                        "-bitexact",
                        "-f",
                        "framemd5",
                        "-",
                    ],
                }
            ],
            "expect": {
                "kind": "text",
                "ref": "{extra}/" + ref,
                "ref_sha256": hashlib.sha256(x).hexdigest(),
                "exact_space": False,
            },
        }
    )
with open(a.out, "w") as f:
    f.write(
        json.dumps({"schema": 1, "count": len(cases)})[:-1]
        + ', "cases": [\n'
        + ",\n".join(json.dumps(c, separators=(",", ":")) for c in cases)
        + "\n]}\n"
    )
print(f"{len(cases)} AV1 cases, {sum(1 for c in cases if 'match' in c['origin'])} confirmed by libaom's md5")
print("\n".join(notes))
