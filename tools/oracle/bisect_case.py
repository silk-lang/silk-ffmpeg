#!/usr/bin/env python3
"""Find the first stage at which a port departs from the reference build.

    bisect_case.py SAMPLE --ref BUILD/ffmpeg --port "CMD" [--in "OPTIONS BEFORE -i"] [--stream v:0] [--stages a,b]

Stages, in the order a decoder is written. Each runs the same command on both
programs and compares text, so nothing extra has to be built into the port:
  packets   demuxer and parser: timestamps, flags, size and CRC of every packet
  headers   every syntax element of the headers (trace_headers bitstream filter)
  key       key frames only (-skip_frame nokey): intra prediction and transform
  nofilter  all frames without in-loop filters (-skip_loop_filter all): H.264, HEVC, VP8
  full      normal decoding, exact
  float     audio decoded to f32le, compared by value (--tolerance)
For a picture stage the first differing frame is then dumped from both programs
and the plane, sample position and 16x16 block of the first difference are shown.
Reference output is computed on demand and never stored in the repository.
"""

import argparse, array, re, shlex, subprocess, sys

ap = argparse.ArgumentParser()
ap.add_argument("sample")
ap.add_argument("--ref", required=True)
ap.add_argument("--port", required=True)
ap.add_argument("--in", dest="inopt", default="")
ap.add_argument("--stream", default="v:0")
ap.add_argument("--stages")
ap.add_argument("--tolerance", type=float, default=2 / 32768)
a = ap.parse_args()
BASE = ["-v", "error", "-nostdin", "-threads", "1"]
audio = a.stream.startswith("a")
names = a.stages.split(",") if a.stages else ["packets", "headers"] + (["float"] if audio else ["key", "nofilter", "full"])
MAP = ["-map", "0:" + a.stream, "-fps_mode", "passthrough"] if not audio else ["-map", "0:" + a.stream]


def cmd(pre, post):
    return BASE + shlex.split(a.inopt) + pre + ["-i", a.sample] + MAP + post


STAGE = {
    "packets": cmd([], ["-c", "copy", "-bitexact", "-f", "framecrc", "-"]),
    "headers": ["-v", "info"] + cmd([], ["-c", "copy", "-bsf", "trace_headers", "-f", "null", "-"])[2:],
    "key": cmd(["-skip_frame", "nokey"], ["-bitexact", "-f", "framecrc", "-"]),
    "nofilter": cmd(["-skip_loop_filter", "all"], ["-bitexact", "-f", "framecrc", "-"]),
    "full": cmd([], ["-bitexact", "-f", "framecrc", "-"]),
    "float": cmd([], ["-f", "f32le", "-c:a", "pcm_f32le", "-"]),
}


def run(tool, args):
    p = subprocess.run(shlex.split(tool) + args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, stdin=subprocess.DEVNULL)
    return p.returncode, p.stdout, p.stderr


def text(stage, tool):
    rc, out, err = run(tool, STAGE[stage])
    if stage != "headers":
        return rc, [re.sub(r"\s+", " ", l) for l in out.decode().splitlines()], err
    return (
        rc,
        [
            re.sub(r"^\[trace_headers @ \w+\] ", "", l)
            for l in err.decode("utf8", "replace").splitlines()
            if l.startswith("[trace_headers")
        ],
        err,
    )


def picture(stage, row, lines):
    """Locate the first differing sample of frame number `row`."""
    dims = next((re.search(r"(\d+)x(\d+)", l) for l in lines if l.startswith("#dimensions")), None)
    if not dims:
        return
    w, h = int(dims[1]), int(dims[2])
    pre = STAGE[stage][:-4]
    raw = [run(t, pre + ["-frames:v", str(row + 1), "-f", "rawvideo", "-"])[1] for t in (a.ref, a.port)]
    data = [l for l in lines if l and l[0].isdigit()]
    sizes = [int(l.split(",")[4]) for l in data[: row + 1]]
    off, n = sum(sizes[:-1]), sizes[-1]
    x, y = (r[off : off + n] for r in raw)
    i = next((k for k in range(min(len(x), len(y))) if x[k] != y[k]), None)
    if i is None:
        print("  raw frames agree up to the shorter length", len(x), len(y))
        return
    layouts = [
        (b, sw, sh, name)
        for b, bits in ((1, "8-bit"), (2, "9-16 bit"))
        for sw, sh, name in ((1, 1, "4:2:0"), (1, 0, "4:2:2"), (0, 0, "4:4:4"), (None, None, "gray"))
    ]
    for b, sw, sh, name in layouts:
        planes = [(w, h)] if sw is None else [(w, h)] + [((w + sw) >> sw, (h + sh) >> sh)] * 2
        if sum(p * q * b for p, q in planes) != n:
            continue
        for k, (p, q) in enumerate(planes):
            if i >= p * q * b:
                i -= p * q * b
                continue
            s = i // b
            X, Y = s % p, s // p
            f = 1 if k == 0 or sw is None else 1 << sw
            g = 1 if k == 0 or sw is None else 1 << sh
            diff = sum(1 for u, v in zip(x, y) if u != v)
            print(
                f"  plane {'YUV'[k]} x={X} y={Y} (16x16 block {X*f//16},{Y*g//16}), {diff} of {n} bytes differ, {name} at {b} byte(s) per sample"
            )
            return
    print(f"  first difference at byte {i} of {n}")


for s in names:
    if s == "float":
        (r0, x, _), (r1, y, e) = run(a.ref, STAGE[s]), run(a.port, STAGE[s])
        if r0:
            print("float: reference failed")
            continue
        f, g = array.array("f", x[: len(x) & ~3]), array.array("f", y[: len(y) & ~3])
        worst = max((abs(p - q) for p, q in zip(f, g)), default=0)
        at = next((i for i, (p, q) in enumerate(zip(f, g)) if not abs(p - q) <= a.tolerance), None)
        if r1 or at is not None or len(f) != len(g):
            print(
                f"float: DIFFERS at interleaved sample {at}, worst error {worst:.3g}, lengths {len(f)}/{len(g)}\n{e.decode()[-400:]}"
            )
            sys.exit(1)
        print(f"float: same within {a.tolerance:.3g} (worst {worst:.3g})")
        continue
    (r0, x, _), (r1, y, e) = text(s, a.ref), text(s, a.port)
    if r0:
        print(f"{s}: not available for this codec in the reference")
        continue
    if x == y and r1 == 0:
        print(f"{s}: same ({len(x)} lines)")
        continue
    i = next((k for k in range(min(len(x), len(y))) if x[k] != y[k]), min(len(x), len(y)))
    print(
        f"{s}: DIFFERS at line {i + 1}, exit {r1}\n  reference {x[i] if i < len(x) else '(end)'}\n  port      {y[i] if i < len(y) else '(end)'}\n{e.decode('utf8', 'replace')[-400:] if s != 'headers' else ''}"
    )
    if s in ("key", "nofilter", "full") and i < len(x) and x[i][:1].isdigit():
        picture(s, sum(1 for l in x[:i] if l[:1].isdigit()), x)
    sys.exit(1)
