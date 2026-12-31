#!/usr/bin/env python3
"""Encoders of the MPEG family with settings that no case of FATE has: one case for each encoder, and in it a checksum of the packets for each setting.

    gen_encoder_cases.py --ffmpeg FFMPEG_IN_PLAIN_C --samples DIR --out cases-encoders.json --refs refs-extra

Each setting has once given other bytes than C, or shares its code with one that did. The sample is one that cases.json fetches.
"""

import argparse, hashlib, json, os, subprocess, sys

ap = argparse.ArgumentParser()
for o in ("ffmpeg", "samples", "out", "refs"):
    ap.add_argument("--" + o, required=True)
a = ap.parse_args()

SAMPLE = "mov/buck480p30_na.mp4"
START = "123"
PICTURES = "12"
RATE = "-b:v 300k -minrate 300k -maxrate 300k -bufsize 200k"
# For all but Motion JPEG, which has no motion and few of the options.
SETTINGS = [
    "-q:v 2 -g 3",
    RATE,
    "-b:v 400k -mbd rd -trellis 1",
    "-b:v 300k -mpv_flags +qp_rd -mbd rd",
    "-q:v 5 -mpv_flags +mv0+skip_rd -mbd rd",
    "-q:v 5 -trellis 1 -mpv_flags +cbp_rd",
    "-q:v 4 -cmp chroma+sad -subcmp chroma+sse",
    "-q:v 5 -dia_size 514 -cmp satd",
    "-q:v 5 -mepre 2 -dia_size -2 -last_pred 2",
    "-q:v 5 -luma_elim_threshold 4 -chroma_elim_threshold -7",
    "-q:v 5 -noise_reduction 200 -mbd bits",
    "-b:v 200k -lumi_mask 0.2 -dark_mask 0.1 -scplx_mask 0.3 -tcplx_mask 0.2",
]
WITH_B = ["-q:v 4 -bf 2", "-b:v 500k -bf 3", "-q:v 4 -bf 2 -mbd rd -trellis 1", "-q:v 3 -bf 1 -flags +ildct"]
SMALL = "176:144"
LARGE = "352:288"
ENCODERS = {
    "mpeg1video": (LARGE, SETTINGS + WITH_B[:3]),
    "mpeg2video": (LARGE, SETTINGS + WITH_B),
    "mpeg4": (LARGE, SETTINGS + WITH_B + ["-q:v 4 -mpeg_quant 1 -bf 1", "-q:v 4 -ps 500"]),
    "h261": (SMALL, SETTINGS),
    "h263": (SMALL, SETTINGS),
    "h263p": (LARGE, SETTINGS),
    "flv": (LARGE, SETTINGS),
    "msmpeg4v2": (LARGE, SETTINGS),
    "msmpeg4": (LARGE, SETTINGS),
    "wmv1": (LARGE, SETTINGS),
    "wmv2": (LARGE, SETTINGS),
    "rv10": (SMALL, SETTINGS),
    "rv20": (LARGE, SETTINGS),
    "mjpeg": (LARGE, ["-q:v 3", "-b:v 2M", "-q:v 5 -trellis 1", "-q:v 5 -huffman default"]),
}
NAMES = {"flv": "FLV"}


def output(size, encoder, setting, more=()):
    words = setting.split()
    flags = "+bitexact"
    if "-flags" in words:
        i = words.index("-flags")
        flags += words[i + 1]
        del words[i : i + 2]
    video = ["-map", "0:v:0", "-frames:v", PICTURES, "-vf", "scale=" + size + ":flags=bitexact", "-c:v", encoder, "-threads", "1"]
    return video + words + ["-flags", flags, "-fflags", "+bitexact", "-idct", "simple", "-dct", "int", *more, "-f", "md5", "-"]


cases = []
os.makedirs(a.refs + "/encoders", exist_ok=True)
for name, (size, settings) in ENCODERS.items():
    begin = ["-nostdin", "-nostats", "-threads", "1", "-ss", START, "-i", "{samples}/" + SAMPLE]
    steps = [begin + [w for s in settings for w in output(size, name, s)]]
    # Motion JPEG refuses the second pass, and so does H.261 mostly, since it counts all its bits as those that no quantizer changes.
    if name not in ("mjpeg", "h261"):
        steps += [begin + output(size, name, "-b:v 600k" if size == SMALL else "-b:v 900k", ["-pass", n, "-passlogfile", "{work}/passes"]) for n in ("1", "2")]
    text = b""
    for args in steps:
        real = [x.replace("{samples}", a.samples).replace("{work}", a.refs + "/encoders") for x in args]
        p = subprocess.run([a.ffmpeg, "-v", "error"] + real, stdout=subprocess.PIPE)
        if p.returncode:
            sys.exit(name + ": C fails")
        text += p.stdout
    if text.count(b"MD5=") != len(settings) + len(steps) - 1:
        sys.exit(name + ": a checksum is missing")
    log = a.refs + "/encoders/passes-0.log"
    if os.path.exists(log):
        os.remove(log)
    open(f"{a.refs}/encoders/{name}", "wb").write(text)
    cases.append(
        {
            "id": "encoder-" + name, "tier": "1", "verb": "md5",
            "requires": [
                "H264_DECODER", "MOV_DEMUXER", "SCALE_FILTER", NAMES.get(name, name.upper()) + "_ENCODER", "MD5_MUXER", "FILE_PROTOCOL", "PIPE_PROTOCOL"
            ],
            "samples": [SAMPLE], "bytes": os.path.getsize(f"{a.samples}/{SAMPLE}"), "generated": [], "origin": "FFmpeg 9.1 in plain C",
            "steps": [{"op": "ffmpeg", "args": args} for args in steps],
            "expect": {
                "kind": "text", "ref": "{extra}/encoders/" + name, "ref_sha256": hashlib.sha256(text).hexdigest(), "exact_space": False
            },
        }
    )
with open(a.out, "w") as f:
    f.write('{"schema": 1, "count": %d, "cases": [\n' % len(cases))
    f.write(",\n".join(json.dumps(c, separators=(",", ":")) for c in cases) + "\n]}\n")
