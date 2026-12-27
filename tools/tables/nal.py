#!/usr/bin/env python3
"""nal.py FFMPEG_SOURCE: writes packages/core/headers/src/nal_types.silk, the numbers of NAL units and the limits of H.264, HEVC and VVC."""

import os, re, sys

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "packages", "core", "headers", "src")
FILES = [("H.264", "libavcodec/h264.h", "H264_"), ("HEVC", "libavcodec/hevc/hevc.h", "HEVC_"), ("VVC", "libavcodec/vvc.h", "VVC_")]


def notice(text):
    return re.match(r"\s*/\*.*?\*/", text, re.S).group(0).strip()


def owners(text):
    return re.findall(r"^ \* Copyright.*$", text[: text.index("*/")], re.M)


def main():
    root = sys.argv[1]
    texts = [open(os.path.join(root, f)).read() for _, f, _ in FILES]
    head, lines = notice(texts[0]), [o for t in texts for o in owners(t)]
    out = [head.replace("/*\n", "/*\n" + "\n".join(lines) + "\n *\n", 1) if lines else head, ""]
    out.append("// Port of libavcodec/h264.h, libavcodec/vvc.h and libavcodec/hevc/hevc.h (FFmpeg 9.1). Written by tools/tables/nal.py.")
    out.append("//! The types of NAL units and the limits of H.264, HEVC and VVC, with the names of C.")
    for (name, _, prefix), text in zip(FILES, texts):
        text = re.sub(r"/\*.*?\*/|//[^\n]*", "", text, flags=re.S)
        out.append(f"\n// {name}")
        for entry in re.findall(rf"^\s*({prefix}\w+)\s*=\s*([^,}}]+)", text, re.M):
            if re.search(r"UNSPEC|RESERVED|RSV_N|SCALABILITY", entry[0]):
                continue
            out.append(f"pub const {entry[0]}: u32 = {' '.join(entry[1].split())}")
    open(os.path.join(HERE, "nal_types.silk"), "w").write("\n".join(out) + "\n")


main()
