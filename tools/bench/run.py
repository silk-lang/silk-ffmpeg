#!/usr/bin/env python3
"""Time the things that people do most with ffmpeg, on any set of programs that take its command line.

    run.py --inputs DIR NAME=COMMAND... [--select REGEX] [--rounds N] [--lanes N] [--threads] [--json FILE] [--check NAME]

A COMMAND may hold several words ("node apps/web/cli.mjs av.wasm") and starts with VARIABLE=VALUE words if it needs an environment.
Each run has one CPU, and its CPU time counts, with the start of the program. The programs take turns, and the smallest of N rounds is shown.
--lanes runs so many cases side by side, each on a CPU of its own: faster, and rougher. --threads gives a run all CPUs and shows real time.
--check compares what each program makes with what NAME makes, in place of measuring. Make the inputs with inputs.sh.
"""

import argparse, concurrent.futures, hashlib, json, os, queue, re, shlex, subprocess, sys, tempfile, time

# name, inputs with their options, options of the output, format that is timed. `check` takes framecrc in its place where that is null.
CASES = [
    ("start, 0.1 s of sound", "-i {d}/blip.wav", "", "null"),
    ("h264 decode 1080p", "-i {d}/h264.mp4", "-an", "null"),
    ("h264+aac film decode", "-t 20 -i {d}/film.mp4", "", "null"),
    ("hevc decode 1080p", "-i {d}/hevc.mp4", "-an", "null"),
    ("vp9 decode 1080p", "-i {d}/vp9.webm", "-an", "null"),
    ("av1 decode 1080p", "-i {d}/av1.mp4", "-an", "null"),
    ("prores decode 1080p", "-i {d}/prores.mov", "-an", "null"),
    ("mjpeg decode 1080p", "-i {d}/mjpeg.mov", "-an", "null"),
    ("aac decode", "-i {d}/song.m4a", "", "null"),
    ("mp3 decode", "-i {d}/song.mp3", "", "null"),
    ("opus decode", "-i {d}/song.opus", "", "null"),
    ("vorbis decode", "-i {d}/song.ogg", "", "null"),
    ("flac decode", "-i {d}/song.flac", "", "null"),
    ("aac encode", "-t 60 -i {d}/song.wav", "-c:a aac -b:a 128k", "adts"),
    ("opus encode", "-t 60 -i {d}/song.wav", "-c:a opus -strict -2 -b:a 128k", "ogg"),
    ("flac encode", "-i {d}/song.wav", "-c:a flac", "flac"),
    ("mjpeg encode 1080p", "-i {d}/raw.y4m", "-c:v mjpeg -q:v 3", "avi"),
    ("mpeg4 encode 1080p", "-i {d}/raw.y4m", "-frames:v 30 -c:v mpeg4 -q:v 4", "avi"),
    ("png encode 1080p", "-i {d}/raw.y4m", "-frames:v 5 -vf format=rgb24 -c:v png", "image2pipe"),
    ("gif 480p", "-i {d}/raw.y4m", "-vf fps=10,scale=480:-1 -c:v gif", "gif"),
    ("scale 1080p to 720p", "-i {d}/raw.y4m", "-vf scale=1280:720", "null"),
    ("scale 1080p to 720p bilinear", "-i {d}/raw.y4m", "-vf scale=1280:720:flags=bilinear", "null"),
    ("yuv420p to rgb24", "-i {d}/raw.y4m", "-vf format=rgb24", "null"),
    ("yuv420p to rgba", "-i {d}/raw.y4m", "-vf format=rgba", "null"),
    ("rgb24 to yuv420p", "-f rawvideo -pix_fmt rgb24 -s 1920x1080 -i {d}/raw.rgb", "-vf format=yuv420p", "null"),
    ("overlay with alpha", "-i {d}/raw.y4m -i {d}/logo.png", "-filter_complex overlay=100:100", "null"),
    ("crop, pad, flip, fade", "-i {d}/raw.y4m", "-vf crop=1280:720,pad=1920:1080:320:180,hflip,fade=in:0:60", "null"),
    ("transpose", "-i {d}/raw.y4m", "-vf transpose=1", "null"),
    ("resample 44.1 to 48 kHz", "-i {d}/song44.wav", "-ar 48000", "null"),
    ("volume and mix", "-i {d}/song.wav -i {d}/song.wav", "-filter_complex [0:a]volume=0.5[a];[a][1:a]amix=inputs=2", "null"),
    ("remux mp4 to mkv", "-i {d}/film.mp4", "-c copy", "matroska"),
    ("remux mp4 to ts", "-i {d}/film.mp4", "-c copy", "mpegts"),
    ("thumbnail jpeg", "-ss 20 -i {d}/film.mp4", "-frames:v 1 -vf scale=320:-1 -c:v mjpeg", "image2pipe"),
    ("film to mpeg4+aac 480p", "-t 8 -i {d}/film.mp4", "-vf scale=854:480 -c:v mpeg4 -q:v 5 -c:a aac", "avi"),
    ("mpeg2 decode 1080p", "-i {d}/mpeg2.ts", "", "null"),
    ("mpeg4 decode 1080p", "-i {d}/mpeg4.mp4", "", "null"),
    ("vp8 decode 1080p", "-i {d}/vp8.webm", "", "null"),
    ("ac3 decode", "-i {d}/song.ac3", "", "null"),
    ("ac3 encode", "-t 60 -i {d}/song.wav", "-c:a ac3 -b:a 192k", "ac3"),
    ("prores encode 1080p", "-i {d}/raw.y4m", "-frames:v 10 -pix_fmt yuv422p10le -c:v prores", "mov"),
    ("loudnorm", "-t 60 -i {d}/song.wav", "-af loudnorm", "null"),
    ("equalizer", "-i {d}/song.wav", "-af equalizer=f=1000:t=q:w=1:g=5", "null"),
    ("yadif 1080p", "-i {d}/raw.y4m", "-vf yadif", "null"),
    ("gblur 1080p", "-i {d}/raw.y4m", "-frames:v 20 -vf gblur=sigma=5", "null"),
    ("unsharp 1080p", "-i {d}/raw.y4m", "-vf unsharp", "null"),
    ("xfade 1080p", "-i {d}/raw.y4m", "-filter_complex split[a][b];[a][b]xfade=duration=1:offset=1", "null"),
    ("ssim 1080p", "-i {d}/raw.y4m", "-filter_complex split,ssim", "null"),
]

ap = argparse.ArgumentParser()
ap.add_argument("programs", nargs="+")
ap.add_argument("--inputs", required=True)
ap.add_argument("--select", default="")
ap.add_argument("--rounds", type=int, default=3)
ap.add_argument("--lanes", type=int, default=1)
ap.add_argument("--threads", action="store_true")
ap.add_argument("--json")
ap.add_argument("--check")
a = ap.parse_args()
programs = dict(p.split("=", 1) for p in a.programs)
cases = [c for c in CASES if re.search(a.select, c[0])]
cpus = queue.Queue()
for c in sorted(os.sched_getaffinity(0))[-a.lanes:]:
    cpus.put(c)


def command(program, case, form, out):
    words = shlex.split(program)
    env = dict(os.environ, LC_ALL="C")
    while re.match(r"[A-Za-z_]+=", words[0]):
        k, v = words.pop(0).split("=", 1)
        env[k] = v
    _, inputs, options, _ = case
    fill = lambda s: s.replace("{d}", os.path.abspath(a.inputs)).split()
    return words + ["-v", "error", "-y", *fill(inputs), *fill(options), "-bitexact", "-f", form, "-" if form == "null" else out], env


def run(program, case, form):
    """The seconds of a run and the hash of what it made, or why there is none."""
    with tempfile.TemporaryDirectory(dir="/dev/shm" if os.path.isdir("/dev/shm") else None) as d:
        out = d + "/out"
        cmd, env = command(program, case, form, out)
        cpu = None if a.threads else cpus.get()
        try:
            with open(d + "/err", "w+b") as err:
                t = time.perf_counter()
                p = subprocess.Popen(cmd, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=err,
                                     preexec_fn=None if cpu is None else lambda: os.sched_setaffinity(0, {cpu}))
                _, status, use = os.wait4(p.pid, 0)
                p.returncode = os.waitstatus_to_exitcode(status)
                wall = time.perf_counter() - t
                err.seek(0)
                said = err.read().decode(errors="replace").strip()
        finally:
            if cpu is not None:
                cpus.put(cpu)
        if p.returncode != 0:
            return None, f"exit {p.returncode}: {said[-150:]}"
        made = hashlib.md5(open(out, "rb").read()).hexdigest() if a.check else ""
        return (wall if a.threads else use.ru_utime + use.ru_stime), made


def measure(case):
    if a.check:
        form = "framecrc" if case[3] == "null" else case[3]
        made = {n: run(p, case, form) for n, p in programs.items()}
        return {n: why if t is None else "no reference" if made[a.check][0] is None else "same" if why == made[a.check][1] else "OTHER"
                for n, (t, why) in made.items()}
    best = {}
    for _ in range(a.rounds):
        for n, p in programs.items():
            t, why = run(p, case, case[3])
            if t is None:
                best[n] = why
            elif not isinstance(best.get(n), str):
                best[n] = min(t, best.get(n, t))
    return best


results = {}
width = max(len(c[0]) for c in cases)
print(" " * width, *(f"{n:>12}" for n in programs))
with concurrent.futures.ThreadPoolExecutor(1 if a.threads else a.lanes) as pool:
    for case, r in zip(cases, pool.map(measure, cases)):
        results[case[0]] = r
        cell = lambda v: f"{v:12.3f}" if isinstance(v, float) else f"{v[:12]:>12}"
        print(f"{case[0]:{width}}", *(cell(r[n]) for n in programs), flush=True)
        for n, v in r.items():
            if isinstance(v, str) and v not in ("same", "OTHER", "no reference"):
                print(f"    {n}: {v}")
if a.json:
    json.dump(results, open(a.json, "w"), indent=1)
sys.exit(any(isinstance(v, str) and v != "same" for r in results.values() for v in r.values()))
