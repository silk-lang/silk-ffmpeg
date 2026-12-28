#!/usr/bin/env python3
"""Extract FATE cases from FFmpeg's tests/fate/*.mak into cases.json.

    gen_cases.py --ffmpeg SRC --tiers tiers.json --index suite-index.tsv --out cases.json
                 [--tier 1 --tier 1e] [--report report.json]

GNU make itself evaluates the .mak files (fate_eval.mk), so foreach/eval/call and
target-specific variables expand exactly as in FFmpeg. The shell verbs of
tests/fate-run.sh are then compiled to explicit steps, so a runner needs no shell.
Needs: GNU make >= 4.0 and the unpacked FFmpeg source. Not a configured build.
"""

import argparse, collections, concurrent.futures, hashlib, json, os, re, shlex, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
KINDS = ("DECODER", "ENCODER", "DEMUXER", "MUXER", "FILTER", "PROTOCOL", "BSF", "PARSER")
SCHEMA = 1

# ---------------------------------------------------------------- evaluation


class Fate:
    def __init__(self, src):
        self.src = os.path.abspath(src)
        d = os.path.join(self.src, "tests")
        text = "".join(
            open(os.path.join(d, "fate", f)).read() for f in sorted(os.listdir(os.path.join(d, "fate"))) if f.endswith(".mak")
        )
        text += open(os.path.join(d, "api/Makefile")).read() + open(os.path.join(d, "Makefile")).read()
        self.text = text
        self.direct = sorted(set(re.findall(r"\$\(CONFIG_([A-Z0-9_]+)\)", text)) - {"CHECKASM", "SMALL", "UNSTABLE"})

    def make(self, goal, out, on=(), off=()):
        p = subprocess.run(
            [
                "make",
                "-f",
                os.path.join(HERE, "fate_eval.mk"),
                f"FFSRC={self.src}",
                f"OUT={out}",
                "DIRECT=" + " ".join(self.direct),
                "ON=" + " ".join(on),
                "OFF=" + " ".join(off),
                goal,
            ],
            cwd=out,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            text=True,
        )
        if p.returncode:
            raise SystemExit("make failed:\n" + "\n".join(l for l in p.stderr.splitlines() if "recipe for target" not in l))

    def names(self, on=(), off=()):
        with tempfile.TemporaryDirectory() as t:
            self.make("list", t, on, off)
            return set(open(t + "/list").read().split()), set(open(t + "/seen").read().split())

    def dump(self, on=()):
        with tempfile.TemporaryDirectory() as t:
            self.make("dump", t, on)
            res = {}
            for n in open(t + "/list").read().split():
                res[n] = dict(l.split("=", 1) for l in open(f"{t}/{n}").read().split("\n") if "=" in l)
            return res


def component_set(spec):
    s = set()
    for kind, names in spec.items():
        s |= {n if kind == "BARE" else f"{n}_{kind}" for n in names.split()}
    return s


# ---------------------------------------------------------------- fate-run.sh verbs


class Unsupported(Exception):
    pass


SCALE_FLAGS = "+accurate_rnd+bitexact"
FLAGS = f"-flags +bitexact -sws_flags {SCALE_FLAGS} -fflags +bitexact"
COMMON = f"-flags +bitexact -idct simple -sws_flags {SCALE_FLAGS} -fflags +bitexact"
# fate-run.sh assigns DEC_OPTS/ENC_OPTS twice at top level; the later one wins
# for every verb because verbs run after the whole file is read.
ENC2 = f"{COMMON} -threads 1 -dct fastint"
RAW_SRC = "{work}/tests/vsynth1/%02d.pgm"
PCM_SRC = "{work}/tests/data/asynth1.sw"


def absolute(p):
    return p if re.match(r"/|\{|[a-zA-Z]:/", p) else "{work}/" + p


class Verbs:
    """Each method mirrors the function of the same name in tests/fate-run.sh."""

    def __init__(self, v):
        self.t = v["name"][5:]
        self.threads = v["threads"] or "1"
        self.ttype = v["thread_type"] or "frame+slice"
        self.cpuflags = v["cpuflags"] or "all"
        self.unit = v["cmp_unit"] or "2"
        self.shift = v["cmp_shift"] or "0"
        self.dec2 = f"{COMMON} -threads {self.threads}"
        self.dir = "tests/data/fate"
        self.steps, self.outputs = [], set()

    def step(self, op, **kw):
        self.steps.append({"op": op, **kw})

    def out(self, p):
        self.outputs.add(p)
        return p

    # -- runners
    def ffmpeg(self, *a, **kw):
        argv = ["-nostdin", "-nostats", "-noauto_conversion_filters", "-cpuflags", self.cpuflags]
        for w in " ".join(a).split():  # the shell word-splits $@ here
            if w == "-i":
                argv += ["-hwaccel", "none", "-threads", self.threads, "-thread_type", self.ttype]
            argv.append(w)
        self.step("ffmpeg", args=argv, **kw)

    def run(self, tool, *a, **kw):
        if tool in ("ffmpeg", "ffprobe"):
            self.step(tool, args=list(a), **kw)
        elif tool == "libavformat/tests/seek":
            self.step("seek", args=list(a), **kw)
        else:
            raise Unsupported(f"tool {tool}")

    def probe(self, *a, **kw):
        self.run("ffprobe", "-bitexact", "-threads", self.threads, *a, **kw)

    def avconv(self, *a, **kw):
        pre = f"-nostdin -nostats -noauto_conversion_filters -y -cpuflags {self.cpuflags} -filter_threads {self.threads}"
        self.step("ffmpeg", args=(pre + " " + " ".join(a)).split(), **kw)

    def md5sum(self, f):
        self.step("md5", file=f)

    def size(self, f):
        self.step("size", file=f)

    # -- plain ffmpeg output
    def framecrc(self, *a):
        self.ffmpeg(*a, "-bitexact -f framecrc -")

    def framemd5(self, *a):
        self.ffmpeg(*a, "-bitexact -f framemd5 -")

    def ffmetadata(self, *a):
        self.ffmpeg(*a, "-bitexact -f ffmetadata -")

    def crc(self, *a):
        self.ffmpeg(*a, "-f crc -")

    def md5pipe(self, *a):
        self.ffmpeg(*a, "md5:")

    def pcm(self, *a):
        self.ffmpeg("-auto_conversion_filters", *a, "-vn -f s16le -")

    def fmtstdout(self, fmt, *a):
        self.ffmpeg("-bitexact", *a, f"-bitexact -f {fmt} -")

    def md5(self, *a):
        f = self.out(f"{self.dir}/{self.t}.out")
        self.ffmpeg("-y", *a, absolute(f))
        self.step("md5", file=f, bare=True)

    # -- ffprobe output
    def probefmt(self, *a):
        self.probe("-show_entries", "format=format_name", "-print_format", "default=nw=1:nk=1", *a)

    def probecodec(self, *a):
        self.probe("-show_entries", "stream=codec_name", "-print_format", "default=nw=1:nk=1", *a)

    def probeaudiostream(self, *a):
        self.probe("-show_entries", "stream=codec_name,codec_time_base,sample_fmt,channels,channel_layout:side_data", *a)

    def probetags(self, *a):
        self.probe("-show_entries", "format_tags", *a)

    def probeframes(self, *a):
        self.probe("-show_frames", *a)

    def probechapters(self, *a):
        self.probe("-show_chapters", *a)

    def ffprobe_demux(self, f, *a):
        self.run(
            "ffprobe",
            "-print_filename",
            "" if f[0] == "-" else os.path.basename(f),
            "-of",
            "compact",
            "-bitexact",
            "-threads",
            self.threads,
            "-show_format",
            "-show_streams",
            "-show_packets",
            "-show_data_hash",
            "CRC32",
            f,
            *a,
        )

    def probegaplessinfo(self, f, *a):
        self.probe(
            "-select_streams", "a", "-show_entries", "format=start_time,duration:stream=index,start_pts,duration_ts", f, *a
        )
        self.probe(
            "-select_streams",
            "a",
            "-of",
            "compact",
            "-count_packets",
            "-show_entries",
            "packet=pts,dts,duration,flags:packet_side_data:stream=nb_read_packets",
            f,
            *a,
            lines=[8, 9],
        )
        self.probe(
            "-select_streams",
            "a",
            "-of",
            "compact",
            "-count_frames",
            "-show_entries",
            "frame=pts,pkt_dts,best_effort_timestamp,pkt_duration,nb_samples:stream=nb_read_frames",
            f,
            *a,
            lines=[8, 9],
        )

    def run_with_temp(self, create, process, ext):
        f = self.out(f"{self.dir}/{self.t}.{ext}")
        self.run(*create.split(), f)
        self.run(*process.split(), f)

    def run_with_patched_temp(self, create, process, ext, *patch):
        f = self.out(f"{self.dir}/{self.t}.{ext}")
        self.run(*create.split(), f)
        for off, octal in zip(patch[::2], patch[1::2]):
            data = re.fullmatch(r"(?:\\0[0-7]{1,3})+", octal)  # printf %b octal escapes
            if not data:
                raise Unsupported("patch bytes")
            self.step("patch", file=f, offset=int(off), hex=bytes(int(o, 8) for o in re.findall(r"\\0([0-7]{1,3})", octal)).hex())
        self.run(*process.split(), f)

    # -- encode or remux, then decode
    def enc_dec_pcm(self, ofmt, dfmt, pfmt, src, *a):
        f = self.out(f"{self.dir}/{self.t}.{ofmt}")
        self.ffmpeg("-auto_conversion_filters -i", absolute(src), *a, f"-f {ofmt} -y", absolute(f))
        self.ffmpeg("-auto_conversion_filters -bitexact -i", absolute(f), f"-c:a pcm_{pfmt} -fflags +bitexact -f {dfmt} -")

    def enc_dec(self, ifmt, src, ofmt, oopt, dfmt, dopt="", dopt_in="", probe="", twopass=""):
        enc = self.out(f"{self.dir}/{self.t}.{ofmt}")
        dec = self.out(f"{self.dir}/{self.t}.out.{dfmt}")
        if twopass:
            raise Unsupported("two-pass enc_dec")
        self.ffmpeg(
            "-auto_conversion_filters -f", ifmt, self.dec2, "-i", absolute(src), ENC2, oopt, FLAGS, f"-f {ofmt} -y", absolute(enc)
        )
        self.md5sum(enc)
        self.size(enc)
        self.ffmpeg(
            "-auto_conversion_filters", dopt_in, self.dec2, "-i", absolute(enc), ENC2, dopt, FLAGS, f"-f {dfmt} -y", absolute(dec)
        )
        self.md5sum(dec)
        self.step("psnr", a=src, b=dec, unit=self.unit, shift=int(self.shift))
        if probe:
            self.probe(*probe.split(), absolute(enc))

    def transcode(self, ifmt, src, efmt, eopt="", final="", probe="", extra="", final_dec="", eopt_in="", final_mux=""):
        enc = self.out(f"{self.dir}/{self.t}.{efmt}")
        if extra:
            extra = f"{self.dec2} {extra}"
        s = src if ifmt == "lavfi" else absolute(src)
        self.ffmpeg("-f", ifmt, self.dec2, eopt_in, "-i", s, extra, ENC2, eopt, FLAGS, f"-f {efmt} -y", absolute(enc))
        self.md5sum(enc)
        self.size(enc)
        self.ffmpeg(self.dec2, final_dec, "-i", absolute(enc), ENC2, FLAGS, final, f"-f {final_mux or 'framecrc'} -")
        if probe:
            self.probe(*probe.split(), absolute(enc))

    def generic_tags(self, ifmt, src, efmt, codec, extra=""):
        self.transcode(ifmt, src, efmt, f"-c:a {codec} {extra}", "-c copy", "-show_entries format_tags")

    def stream_demux(self, ifmt, src, sopt="", eopt="", probe=""):
        self.ffmpeg(self.dec2, "-f", ifmt, sopt, "-i", absolute(src), ENC2, FLAGS, eopt, "-f framecrc -")
        if probe:
            self.probe(*probe.split(), absolute(src))

    def stream_remux(self, ifmt, src, sopt, efmt, maps="", final_dec="", final="", probe=""):
        enc = self.out(f"{self.dir}/{self.t}.{efmt}")
        self.ffmpeg("-f", ifmt, sopt, "-i", absolute(src), maps, "-codec copy", FLAGS, f"-f {efmt} -y", absolute(enc))
        self.md5sum(enc)
        self.size(enc)
        self.ffmpeg(self.dec2, final_dec, "-i", absolute(enc), ENC2, FLAGS, final, "-f framecrc -")
        if probe:
            self.probe(*probe.split(), absolute(enc))

    def gapless(self, src, extra=""):
        s, n = absolute(src), 0
        for seek, copy in (
            ("", 1),
            ("", 0),
            ("-ss 0 -seek_timestamp 1", 1),
            ("-ss 0 -seek_timestamp 1", 0),
            ("-ss 5 -seek_timestamp 1", 1),
        ):
            if copy:
                n += 1
                f = self.out(f"{self.dir}/{self.t}.out-{n}")
                self.ffmpeg("-auto_conversion_filters", extra, seek, "-i", s, "-bitexact -c:a copy -f framecrc -y", absolute(f))
                self.md5sum(f)
            else:
                self.ffmpeg("-auto_conversion_filters", extra, seek, "-i", s, "-bitexact -f wav md5:")

    def gaplessenc(self, src, fmt, codec):
        f = self.out(f"{self.dir}/{self.t}.out-1")
        self.ffmpeg("-i", absolute(src), f"-bitexact -map 0:a -c:a {codec} -af aresample -f {fmt} -y", absolute(f))
        self.probegaplessinfo(absolute(f))

    def audio_match(self, src, ref, extra=""):
        f = self.out(f"{self.dir}/{self.t}.wav")
        self.ffmpeg("-auto_conversion_filters -i", absolute(src), "-bitexact", extra, "-y", absolute(f))
        self.step("audiomatch", a=f, b=ref)

    def seek_staggered(self, src, offset, *a):
        f = self.out(f"{self.dir}/{self.t}.mov")
        self.ffmpeg(
            "-i", src, "-itsoffset", offset, "-i", src, "-map 0:a -map 1:a -c copy -fflags +bitexact -f mov -y", absolute(f)
        )
        self.run("libavformat/tests/seek", absolute(f), *a)

    def concat(self, template, sample, mode="", extra=""):
        f = self.out(f"{self.dir}/{self.t}.ffconcat")
        self.step("template", template=template, file=f, replace={"%SRCFILE%": sample})
        base = ["-show_streams", "-show_packets"]
        if mode == "md5":
            p = self.out(f"{self.dir}/{self.t}.ffprobe")
            self.probe(*base, "-safe", "0", *extra.split(), absolute(f), to=p)
            self.md5sum(p)
        else:
            self.probe(*base, "-of", "compact=p=0:nk=1", "-safe", "0", *extra.split(), absolute(f))

    def seek_concat(self, template, sample, *a):
        f = self.out(f"{self.dir}/{self.t}.ffconcat")
        self.step("template", template=template, file=f, replace={"%SRCFILE%": sample})
        self.run("libavformat/tests/seek", absolute(f), "-safe", "0", *a)

    # -- lavf-* (av_convert style) verbs
    def _lavf(self, f, enc_args, dec_args, crc=True):
        self.avconv(enc_args, "{work}/" + f)
        self.md5sum(f)
        self.size(f)
        if crc:
            self._crc(f, dec_args)

    def _crc(self, f, args):
        self.avconv(args, "-f crc -", prefix=f + " ")

    def lavf_audio(self, iopt="", oopt="", dopt="", crc=""):
        t = self.t.replace("lavf-", "", 1)
        f = self.out(f"tests/data/lavf/lavf.{t}")
        self._lavf(
            f,
            f"-auto_conversion_filters {self.dec2} {iopt} -ar 44100 -f s16le -i {PCM_SRC} {ENC2} -metadata title=lavftest -t 1 -qscale 10 {oopt}",
            f"-auto_conversion_filters {self.dec2} {dopt} -i {{work}}/{f}",
            crc != "disable_crc",
        )

    def lavf_container(self, iopt="", oopt="", crc=""):
        t = self.t.replace("lavf-", "", 1)
        f = self.out(f"tests/data/lavf/lavf.{t}")
        self._lavf(
            f,
            f"-auto_conversion_filters {self.dec2} -f image2 -c:v pgmyuv -i {RAW_SRC} {self.dec2} -ar 44100 -f s16le {iopt} -i {PCM_SRC} {ENC2} -metadata title=lavftest -b:a 64k -t 1 -qscale:v 10 {oopt}",
            f"-auto_conversion_filters {self.dec2} -i {{work}}/{f} {crc}",
            crc != "disable_crc",
        )

    def lavf_container_attach(self, o=""):
        self.lavf_container("", f"{o} -attach {{work}}/tests/vsynth1/00.pgm -metadata:s:t mimetype=image/x-portable-greymap")

    def lavf_container_timecode_nodrop(self, o=""):
        self.lavf_container("", f"{o} -timecode 02:56:14:13")

    def lavf_container_timecode_drop(self, o=""):
        self.lavf_container("", f"{o} -timecode 02:56:14.13 -r 30000/1001")

    def lavf_container_timecode(self, o=""):
        self.lavf_container_timecode_nodrop(o)
        self.lavf_container_timecode_drop(o)
        self.lavf_container("", o)

    def lavf_container_fate(self, src, iopt="", oopt="", dopt="", probe=""):
        t = self.t.replace("lavf-fate-", "", 1)
        f = self.out(f"tests/data/lavf-fate/lavf.{t}")
        self._lavf(
            f,
            f"-auto_conversion_filters {self.dec2} {iopt} -i {{samples}}/{src} {ENC2} -metadata title=lavftest {oopt} -vcodec copy -acodec copy",
            f"-auto_conversion_filters {self.dec2} -i {{work}}/{f} {dopt}",
        )
        if probe:
            self.probe(*probe.split(), f)

    def lavf_image(self, eopt="", dopt="", nosum=""):
        t = self.t.replace("lavf-", "", 1)
        d = f"tests/data/images/{t}"
        f = self.out(f"{d}/%02d.{t}")
        self.avconv(
            self.dec2,
            "-f image2 -c:v pgmyuv -i",
            RAW_SRC,
            eopt,
            ENC2,
            "-metadata title=lavftest -vf scale -frames 13 -y -qscale 10 {work}/" + f,
        )
        if not nosum:
            g = self.out(f"{d}/02.{t}")
            self.md5sum(g)
            self.size(g)
        self._crc(f, f"-auto_conversion_filters {self.dec2} {dopt} -i {{work}}/{f} {dopt}")

    def lavf_image2pipe(self):
        t = self.t.replace("lavf-", "", 1).removesuffix("pipe")
        f = self.out(f"tests/data/lavf/{t}pipe.{t}")
        self._lavf(
            f,
            f"-auto_conversion_filters {self.dec2} -f image2 -c:v pgmyuv -i {RAW_SRC} -f image2pipe {ENC2} -metadata title=lavftest -t 1 -qscale 10",
            f"-auto_conversion_filters {self.dec2} -f image2pipe -i {{work}}/{f}",
        )

    def lavf_video(self, eopt="", oopt=""):
        t = self.t.replace("lavf-", "", 1)
        f = self.out(f"tests/data/lavf/lavf.{t}")
        self._lavf(
            f,
            f"-auto_conversion_filters {self.dec2} -f image2 -c:v pgmyuv -i {RAW_SRC} {ENC2} -metadata title=lavftest -t 1 -qscale 10 {eopt} {oopt}",
            f"-auto_conversion_filters {self.dec2} -i {{work}}/{f} {eopt}",
        )


SUFFIX = [
    (re.compile(r"\s*;\s*test \$\? -ne 0\s*$"), "nonzero"),
    (re.compile(r"\s*;\s*test \$\? -eq (\d+)\s*$"), None),
    (re.compile(r"\s*(;|\|\|)\s*true\s*$"), "any"),
]


def shell_words(cmd):
    """Words of a single simple command, or Unsupported if it needs a real shell."""
    bare = re.sub(r"'[^']*'|\"[^\"]*\"|\\.", "", cmd)
    if re.search(r"[|;&<>()`$]", bare) or "$" in cmd:
        raise Unsupported("shell syntax")
    return shlex.split(cmd)


def compile_cmd(v):
    cmd, exit_ = v["cmd"].strip(), 0
    for rx, val in SUFFIX:
        m = rx.search(cmd)
        if m:
            exit_ = val or int(m[1])
            cmd = cmd[: m.start()]
            break
    w = shell_words(cmd)
    v = dict(v)
    while w and re.fullmatch(r"(threads|thread_type|cpuflags)=\S+", w[0]):
        k, val = w.pop(0).split("=")
        v[k] = val
    if not w:
        raise Unsupported("empty command")
    verbs = Verbs(v)
    f = getattr(verbs, w[0], None)
    if f is None or w[0] in ("step", "out", "avconv", "md5sum", "size") or w[0].startswith("_"):
        raise Unsupported(f"verb {w[0]}")
    try:
        f(*w[1:])
    except TypeError as e:
        raise Unsupported(f"arguments of {w[0]}: {e}")
    return w[0], verbs, exit_


# ---------------------------------------------------------------- cases

SAMPLE = re.compile(r"\{samples\}/([^\s|'\",;\[\]]+)")


def map_strings(x, f, skip=("prefix", "op")):
    if isinstance(x, str):
        return f(x)
    if isinstance(x, list):
        return [map_strings(i, f) for i in x]
    if isinstance(x, dict):
        return {k: i if k in skip else map_strings(i, f) for k, i in x.items()}
    return x


def strings(x):
    if isinstance(x, str):
        yield x
    elif isinstance(x, (list, tuple)):
        for i in x:
            yield from strings(i)
    elif isinstance(x, dict):
        yield from strings(list(x.values()))


# Samples read by the rules that make generated inputs, not named by the case itself.
GENERATOR_SAMPLES = {
    "tests/data/vsynth_lena.yuv": "lena.pnm",
    "tests/data/generic-tags.mp3": "audiomatch/square3.mp3",
    "tests/data/hevc-mp4.mov": "hevc-conformance/WPP_A_ericsson_MAIN10_2.bit",
}

# The ffmpeg tool inserts these filters itself (HEIF grids) or a filter script does; the .mak files do not say so.
EXTRA_REQUIRES = [
    (r"heif-merge|still-image-(alpha-grid|gainmap|grid|iovl)", ["XSTACK_FILTER"]),
    (r"mov-mp4-iamf", ["CHANNELMAP_FILTER"]),
    (r"binsub-mksenc", ["MD5_PROTOCOL"]),
    (r"dsf-dst", ["IFF_DEMUXER"]),
    (r"overlay-dvdsub-2397", ["DCA_DECODER"]),
]


def find_samples(objs, index):
    """Sample files named by the case; expands %03d patterns and playlist folders."""
    found, unknown = set(), set()
    for s in strings(objs):
        for m in SAMPLE.finditer(s):
            p = re.sub(r"/{2,}", "/", m[1])
            for q in (p, p.split(":")[0], p.split("?")[0], p.rstrip(")")):
                if q in index:
                    found.add(q)
                    break
            else:
                rx = re.compile(re.sub(r"%0?(\d*)d", r"\\d+", re.escape(p).replace("%", "%")) + r"$")
                hits = {q for q in index if rx.match(q)} if "%" in p else {q for q in index if q.startswith(p.rstrip("/") + "/")}
                if hits:
                    found |= hits
                else:
                    unknown.add(p)
                    continue
            # Playlists and manifests name sibling files that make cannot see.
            if re.search(r"\.(m3u8|mpd|ffconcat|xml|concat)$", p):
                d = os.path.dirname(p) + "/"
                found |= {q for q in index if q.startswith(d)}
    return sorted(found), sorted(unknown)


def comparison(v, src, ref_text):
    cmp_, ref = v["cmp"] or "diff", v["ref"]
    # fate-run.sh passes these unquoted, so "31512 - 20480" reaches compare() as 31512.
    num = lambda k, d: float(v[k].split()[0]) if v[k] else d
    if cmp_ in ("null",):
        return {"kind": "none"}
    if cmp_ == "oneline":
        return {"kind": "text", "text": ref + "\n"}
    if cmp_ == "grep":
        if re.search(r"[*^$\[\]\\]", ref):
            raise Unsupported("grep pattern")
        return {"kind": "stderr-contains", "text": ref}
    r = ref or f"{src}/tests/ref/fate/{v['name'][5:]}"
    if r == "/dev/null":
        return {"kind": "text", "text": ""}
    if cmp_ in ("oneoff", "stddev"):
        return {
            "kind": "samples",
            "ref": r,
            "metric": "maxdiff" if cmp_ == "oneoff" else "stddev",
            "unit": v["cmp_unit"] or "2",
            "shift": int(v["cmp_shift"] or 0),
            "target": num("cmp_target", 0),
            "tolerance": num("fuzz", 1),
            "size_tolerance": int(num("size_tolerance", 0)),
        }
    if cmp_ not in ("diff", "rawdiff"):
        raise Unsupported(f"cmp {cmp_}")
    if not os.path.exists(r):
        raise Unsupported("reference file missing")
    data = open(r, "rb").read()
    ref_text[r] = data
    return {"kind": "text", "ref": r, "ref_sha256": hashlib.sha256(data).hexdigest(), "exact_space": cmp_ == "rawdiff"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ffmpeg", required=True)
    ap.add_argument("--tiers", required=True)
    ap.add_argument("--index", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--report")
    ap.add_argument("--cache", help="reuse component probes")
    ap.add_argument("--tier", action="append")
    ap.add_argument("-j", type=int, default=2)
    a = ap.parse_args()
    fate = Fate(a.ffmpeg)
    spec = json.load(open(a.tiers))
    src = fate.src
    index = {l.split("\t")[0]: int(l.split("\t")[1]) for l in open(a.index)}
    tiers = a.tier or [k for k in spec if k not in ("_doc", "support")]
    full, universe = fate.names()
    print(f"{len(full)} FATE tests in all", file=sys.stderr)

    allowed, cases, skipped, tier_total = component_set(spec["support"]), [], collections.defaultdict(list), {}
    unknown = {c for t in ["support"] + tiers for c in component_set(spec[t])} - universe - set(fate.direct)
    base, _ = fate.names(on=allowed)
    taken = set(base)
    for tier in tiers:
        allowed = allowed | component_set(spec[tier])
        on = sorted(allowed)
        tests = fate.dump(on=on)
        new = sorted(set(tests) - taken)
        taken |= set(tests)
        tier_total[tier] = len(new)
        requires, start = collections.defaultdict(set), len(cases)
        for n in new:
            v = {k: s.replace("@SAMPLES@", "{samples}").replace("@WORK@", "{work}") for k, s in tests[n].items()}
            try:
                refs = {}
                verb, verbs, exit_ = compile_cmd(v)
                for p in v["prereqs"].split():  # a sample copied next to a playlist
                    if m := re.match(r"tests/data/samples/(.*)", p):
                        verbs.steps.insert(
                            0,
                            {
                                "op": "copy",
                                "from": "{samples}/" + m[1],
                                "file": verbs.out("tests/data/samples/" + m[1].replace("/", "_")),
                            },
                        )
                # A few cases read a file another case wrote: run its steps first, silently.
                for d in reversed([p for p in v["prereqs"].split() if p.startswith("fate-")]):
                    if d not in tests:
                        raise Unsupported("needs output of another test")
                    dv = {k: s.replace("@SAMPLES@", "{samples}").replace("@WORK@", "{work}") for k, s in tests[d].items()}
                    if any(p.startswith("fate-") for p in dv["prereqs"].split()):
                        raise Unsupported("needs a chain of tests")
                    _, dverbs, _ = compile_cmd(dv)
                    verbs.steps = [
                        dict(x, quiet=True) for x in dverbs.steps if x["op"] not in ("md5", "size", "psnr")
                    ] + verbs.steps
                    verbs.outputs |= dverbs.outputs
                expect = comparison(v, src, refs)
                rel = lambda s: s.replace(src, "{src}")

                def gen(s):  # inputs made by FFmpeg's generators, not by this case
                    s = re.sub(r"(^|/)\./tests/", r"\1tests/", rel(s))
                    if s in verbs.outputs:
                        return s
                    s = re.sub(r"\{work\}/(tests/[^\s|'\",;]+)", lambda m: m[0] if m[1] in verbs.outputs else "{gen}/" + m[1], s)
                    return "{gen}/" + s if re.match(r"tests/(data|vsynth\d)/", s) else s

                steps = map_strings(verbs.steps, gen)
                expect = map_strings(expect, rel)
                if expect["kind"] == "samples":
                    expect["ref"] = gen(expect["ref"])
                samples, miss = find_samples([steps, expect], index)
                if miss:
                    raise Unsupported("sample not in suite: " + ", ".join(miss))
                generated = sorted({m for s in strings([steps, expect]) for m in re.findall(r"\{gen\}/([^\s|'\",;]+)", s)})
                samples = sorted({*samples, *(GENERATOR_SAMPLES[g] for g in generated if g in GENERATOR_SAMPLES)})
                case = {
                    "id": n[5:],
                    "tier": tier,
                    "verb": verb,
                    "requires": [],
                    "samples": samples,
                    "bytes": sum(index[s] for s in samples),
                    "generated": generated,
                    "steps": steps,
                    "expect": expect,
                }
                if exit_ != 0:
                    case["exit"] = exit_
                cases.append(case)
            except Unsupported as e:
                skipped[str(e).split(":")[0]].append({"id": n[5:], "tier": tier, "why": str(e), "cmd": rel_cmd(v["cmd"], src)})
        # A test needs component C exactly when removing C removes the test.
        probe = [c for c in on if c in universe or c in fate.direct]
        key = hashlib.sha256(json.dumps([fate.text, on, probe, open(HERE + "/fate_eval.mk").read()]).encode()).hexdigest()
        cache = json.load(open(a.cache)) if a.cache and os.path.exists(a.cache) else {}
        if key not in cache:
            print(f"tier {tier}: probing {len(probe)} components", file=sys.stderr)
            with concurrent.futures.ThreadPoolExecutor(a.j) as ex:
                gone = ex.map(lambda c: sorted(set(new) - fate.names(on=on, off=[c])[0]), probe)
                cache[key] = dict(zip(probe, gone))
            if a.cache:
                json.dump(cache, open(a.cache, "w"))
        for comp, lost in cache[key].items():
            for t in lost:
                requires[t].add(comp)
        for c in cases[start:]:
            c["requires"] = sorted(requires["fate-" + c["id"]].union(*(x for rx, x in EXTRA_REQUIRES if re.search(rx, c["id"]))))
    cases.sort(key=lambda c: (c["tier"], c["id"]))
    ver = open(src + "/RELEASE").read().strip()
    with open(a.out, "w") as f:
        f.write(json.dumps({"schema": SCHEMA, "ffmpeg": ver, "count": len(cases)})[:-1] + ', "cases": [\n')
        f.write(",\n".join(json.dumps(c, separators=(",", ":")) for c in cases) + "\n]}\n")
    allsamples = {s for c in cases for s in c["samples"]}
    rep = {
        "all_tests": len(full),
        "selected": tier_total,
        "covered": collections.Counter(c["tier"] for c in cases),
        "by_component": dict(sorted(collections.Counter(r for c in cases for r in c["requires"]).items(), key=lambda x: -x[1])),
        "compare": collections.Counter(c["expect"]["kind"] for c in cases),
        "verbs": collections.Counter(c["verb"] for c in cases),
        "samples": len(allsamples),
        "sample_bytes_rounded": sum(index[s] for s in allsamples),
        "generated_inputs": sorted({g for c in cases for g in c["generated"]}),
        "skipped_counts": {k: len(x) for k, x in skipped.items()},
        "skipped": skipped,
        "components_not_in_mak": sorted(unknown),
    }
    if a.report:
        json.dump(rep, open(a.report, "w"), indent=1)
    print(
        json.dumps({k: x for k, x in rep.items() if k not in ("skipped", "by_component", "generated_inputs")}, indent=1),
        file=sys.stderr,
    )


def rel_cmd(c, src):
    return c.replace(src, "{src}")


if __name__ == "__main__":
    main()
