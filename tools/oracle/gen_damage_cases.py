#!/usr/bin/env python3
"""Cases of damaged H.264, which FATE has almost none of. What is concealed depends on what older pictures and macroblocks left behind.

    gen_damage_cases.py --ffmpeg FFMPEG_IN_PLAIN_C --samples DIR --out cases-damage.json --refs refs-extra

A reference is written only if C gives the same with fresh memory full of other values. The samples are ones that cases.json fetches.
"""

import argparse, hashlib, json, os, subprocess, sys

ap = argparse.ArgumentParser()
for o in ("ffmpeg", "samples", "out", "refs"):
    ap.add_argument("--" + o, required=True)
a = ap.parse_args()

# Name, sample, start and how many pictures. The first one needs what the loop filter leaves for the concealment, the second one what
# pictures in front of the start leave that nobody sees.
CASES = [
    ("h264-10bit", "h264/h264refframeregression.mp4", None, "200000", "60"),
    ("h264-seek", "mov/buck480p30_na.mp4", "3.5", "20000", "30"),
]
cases = []
os.makedirs(a.refs + "/damage", exist_ok=True)
for name, sample, start, amount, count in CASES:
    args = ["-nostdin", "-nostats", "-threads", "1", "-bsf:v", "noise=amount=" + amount] + (["-ss", start] if start else [])
    args += ["-i", "{samples}/" + sample, "-map", "0:v:0", "-frames:v", count, "-bitexact", "-f", "framemd5", "-"]
    real = [x.replace("{samples}", a.samples) for x in args]
    out = {
        subprocess.run([a.ffmpeg, "-v", "error"] + real, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=dict(os.environ, MALLOC_PERTURB_=v)).stdout
        for v in ("0", "7", "128", "255")
    }
    if len(out) != 1 or not min(out):
        sys.exit(name + ": C does not give one result")
    text = out.pop()
    open(f"{a.refs}/damage/{name}", "wb").write(text)
    cases.append(
        {
            "id": "damage-" + name, "tier": "1", "verb": "framemd5",
            "requires": ["H264_DECODER", "MOV_DEMUXER", "NOISE_BSF", "FILE_PROTOCOL", "PIPE_PROTOCOL", "RAWVIDEO_ENCODER", "FRAMEMD5_MUXER"],
            "samples": [sample], "bytes": os.path.getsize(f"{a.samples}/{sample}"), "generated": [], "origin": "FFmpeg 9.1 in plain C",
            "steps": [{"op": "ffmpeg", "args": args}],
            "expect": {
                "kind": "text", "ref": "{extra}/damage/" + name, "ref_sha256": hashlib.sha256(text).hexdigest(), "exact_space": False
            },
        }
    )
with open(a.out, "w") as f:
    f.write('{"schema": 1, "count": %d, "cases": [\n' % len(cases))
    f.write(",\n".join(json.dumps(c, separators=(",", ":")) for c in cases) + "\n]}\n")
