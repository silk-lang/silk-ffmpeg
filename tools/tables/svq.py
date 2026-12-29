#!/usr/bin/env python3
"""Generate packages/codecs/svq/src/tables.silk verbatim from FFmpeg 9.1 svq1* sources."""
import re
import sys
from pathlib import Path

SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache/silk-ffmpeg/ffmpeg-9.1"
OUT = Path("packages/codecs/svq/src/tables.silk")


def strip_comments(s: str) -> str:
    s = re.sub(r"/\*.*?\*/", "", s, flags=re.S)
    s = re.sub(r"//.*", "", s)
    return s


def extract_body(text: str, name: str) -> str:
    m = re.search(rf"\b{re.escape(name)}\)?\s*(?:\[[^\]]*\])*\s*=\s*\{{(.*?)\}}\s*;", text, flags=re.S)
    assert m, f"missing {name}"
    return m.group(1)


def parse_nums(body: str):
    return [int(t, 0) for t in re.findall(r"-?(?:0x[0-9a-fA-F]+|\d+)", body)]


def parse_2d(body: str):
    return [parse_nums(m.group(1)) for m in re.finditer(r"\{([^{}]+)\}", body)]


def fmt_1d(name: str, ty: str, vals, cols: int = 16) -> str:
    lines = [f"pub const {name}: [{len(vals)}]{ty} = {{"]
    for i in range(0, len(vals), cols):
        lines.append("  " + ", ".join(str(v) for v in vals[i : i + cols]) + ",")
    lines.append("}")
    return "\n".join(lines)


def fmt_2d(name: str, ty: str, rows: list[list]) -> str:
    c = len(rows[0])
    lines = [f"pub const {name}: [{len(rows)}][{c}]{ty} = {{"]
    for r in rows:
        lines.append("  { " + ", ".join(str(v) for v in r) + " },")
    lines.append("}")
    return "\n".join(lines)


def fmt_3d(name: str, ty: str, mats: list[list[list]]) -> str:
    d1, d2 = len(mats[0]), len(mats[0][0])
    lines = [f"pub const {name}: [{len(mats)}][{d1}][{d2}]{ty} = {{"]
    for m in mats:
        inner = ", ".join("{ " + ", ".join(str(v) for v in r) + " }" for r in m)
        lines.append(f"  {{ {inner} }},")
    lines.append("}")
    return "\n".join(lines)


def main():
    svq1c = (SRC / "libavcodec/svq1.c").read_text()
    svq1d = (SRC / "libavcodec/svq1dec.c").read_text()
    svq1cb = (SRC / "libavcodec/svq1_cb.h").read_text()
    svq1ecb = (SRC / "libavcodec/svq1enc_cb.h").read_text()
    svq1vlc = (SRC / "libavcodec/svq1_vlc.h").read_text()
    h263d = (SRC / "libavcodec/h263data.c").read_text()

    n1 = re.search(r"/\*.*?\*/", svq1c, flags=re.S).group(0)
    n2 = re.search(r"/\*.*?\*/", svq1cb, flags=re.S).group(0)
    n3 = re.search(r"/\*.*?\*/", h263d, flags=re.S).group(0)

    c_1c = strip_comments(svq1c)
    c_1d = strip_comments(svq1d)
    c_cb = strip_comments(svq1cb)
    c_ecb = strip_comments(svq1ecb)
    c_vlc = strip_comments(svq1vlc)
    c_h263 = strip_comments(h263d)

    parts = []
    parts.append(fmt_2d("SVQ1_FRAME_SIZE_TABLE", "u16", parse_2d(extract_body(c_1c, "ff_svq1_frame_size_table"))))
    parts.append(fmt_1d("SVQ1_STRING_TABLE", "u8", parse_nums(extract_body(c_1d, "string_table")), 16))
    for sname, raw_rows, ty in [
        ("SVQ1_BLOCK_TYPE", parse_2d(extract_body(c_vlc, "ff_svq1_block_type_vlc")), "u8"),
        ("SVQ1_INTRA_MEAN", parse_2d(extract_body(c_vlc, "ff_svq1_intra_mean_vlc")), "u16"),
        ("SVQ1_INTER_MEAN", parse_2d(extract_body(c_vlc, "ff_svq1_inter_mean_vlc")), "u16"),
        ("SVQ1_MVTAB", parse_2d(extract_body(c_h263, "ff_mvtab")), "u8"),
    ]:
        parts.append(fmt_1d(f"{sname}_CODES", ty, [r[0] for r in raw_rows], 16))
        parts.append(fmt_1d(f"{sname}_LENS", "u8", [r[1] for r in raw_rows], 16))

    for nm in ("ff_svq1_intra_multistage_vlc", "ff_svq1_inter_multistage_vlc"):
        body = extract_body(c_vlc, nm)
        mats = []
        depth = 0
        start = None
        for i, ch in enumerate(body):
            if ch == "{":
                if depth == 0:
                    start = i + 1
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0 and start is not None:
                    mats.append(parse_2d(body[start:i]))
        parts.append(fmt_2d(nm[3:].upper() + "_CODES", "u8", [[r[0] for r in m] for m in mats]))
        parts.append(fmt_2d(nm[3:].upper() + "_LENS", "u8", [[r[1] for r in m] for m in mats]))

    for kind in ("inter", "intra"):
        for sz in ("4x2", "4x4", "8x4", "8x8"):
            nm = f"svq1_{kind}_codebook_{sz}"
            parts.append(fmt_1d(nm.upper(), "i8", parse_nums(extract_body(c_cb, nm)), 16))

    for nm in ("svq1_inter_codebook_sum", "svq1_intra_codebook_sum"):
        body = extract_body(c_ecb, nm)
        rows = []
        # Parse 4 rows (levels 0..3), each 96 i8 values
        for m in re.finditer(r"\{([^{}]+)\}", body):
            nums = parse_nums(m.group(1))
            if nums:
                rows.append(nums)
        # Ensure 4 rows x 96
        if len(rows) == 4 and all(len(r) == 96 for r in rows):
            parts.append(fmt_2d(nm.upper(), "i8", rows))
        else:
            # Handle nested braces per stage inside each level
            mats = []
            depth = 0
            start = None
            for i, ch in enumerate(body):
                if ch == "{":
                    if depth == 0:
                        start = i + 1
                    depth += 1
                elif ch == "}":
                    depth -= 1
                    if depth == 0 and start is not None:
                        mats.append(parse_nums(body[start:i]))
            assert len(mats) == 4 and all(len(r) == 96 for r in mats), f"{nm}: {len(mats)} {[len(x) for x in mats]}"
            parts.append(fmt_2d(nm.upper(), "i8", mats))

    OUT.write_text(
        f"{n1}\n{n2}\n{n3}\n\n"
        "// Generated by tools/tables/svq.py from FFmpeg 9.1 svq1.c, svq1dec.c, svq1_cb.h, svq1enc_cb.h, svq1_vlc.h, h263data.c.\n\n"
        + "\n\n".join(parts)
        + "\n"
    )
    print(f"GENERATED {OUT} ({len(parts)} tables)")


if __name__ == "__main__":
    main()
