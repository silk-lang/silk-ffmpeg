#!/usr/bin/env python3
"""Generate packages/codecs/realaudio_qdm/src/tables.silk verbatim from FFmpeg 9.1 headers/sources."""
import hashlib
import re
import struct
import sys
from pathlib import Path

SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache/silk-ffmpeg/ffmpeg-9.1"
OUT = Path("packages/codecs/realaudio_qdm/src/tables.silk")


def strip_comments(s: str) -> str:
    s = re.sub(r"/\*.*?\*/", "", s, flags=re.S)
    s = re.sub(r"//.*", "", s)
    return s


def extract_body(text: str, name: str) -> str:
    m = re.search(rf"\b{re.escape(name)}\)?\s*(?:\[[^\]]*\])*\s*=\s*\{{(.*?)\}}\s*;", text, flags=re.S)
    assert m, f"missing {name}"
    return m.group(1)


def parse_nums(body: str, is_float: bool = False):
    toks = re.findall(r"-?(?:0x[0-9a-fA-F]+|\d+(?:\.\d*)?(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)", body)
    if is_float:
        return [float(t) for t in toks]
    return [int(t, 0) for t in toks]


def fmt_1d(name: str, ty: str, vals, cols: int = 12, is_float: bool = False) -> str:
    lines = [f"pub const {name}: [{len(vals)}]{ty} = {{"]
    for i in range(0, len(vals), cols):
        if is_float:
            chunk = ", ".join(f"{repr(float(v))}f32" for v in vals[i : i + cols])
        else:
            chunk = ", ".join(str(v) for v in vals[i : i + cols])
        lines.append(f"  {chunk},")
    lines.append("}")
    return "\n".join(lines)


def fmt_2d(name: str, ty: str, rows: list[list], is_float: bool = False) -> str:
    c = len(rows[0])
    lines = [f"pub const {name}: [{len(rows)}][{c}]{ty} = {{"]
    for r in rows:
        if is_float:
            lines.append("  { " + ", ".join(f"{repr(float(v))}f32" for v in r) + " },")
        else:
            lines.append("  { " + ", ".join(str(v) for v in r) + " },")
    lines.append("}")
    return "\n".join(lines)


def parse_2d(body: str, is_float: bool = False):
    return [parse_nums(m.group(1), is_float) for m in re.finditer(r"\{([^{}]+)\}", body)]


def av_lfg_init_seed(seed: int) -> list[int]:
    """Exact port of FFmpeg libavutil/lfg.c av_lfg_init(c, seed) (AV_MD5 chaining)."""
    tmp = bytearray(16)
    state = [0] * 64
    for i in range(8, 64, 4):
        struct.pack_into("<I", tmp, 0, seed & 0xFFFFFFFF)
        tmp[4] = i
        digest = hashlib.md5(bytes(tmp)).digest()
        words = struct.unpack("<4I", digest)
        for k in range(4):
            state[i + k] = words[k]
        tmp = bytearray(digest)
    return state


def main():
    ra144 = (SRC / "libavcodec/ra144.c").read_text()
    ra288h = (SRC / "libavcodec/ra288.h").read_text()
    cookd = (SRC / "libavcodec/cookdata.h").read_text()
    siprd = (SRC / "libavcodec/siprdata.h").read_text()
    sipr16d = (SRC / "libavcodec/sipr16kdata.h").read_text()

    n1 = re.search(r"/\*.*?\*/", ra144, flags=re.S).group(0)
    n2 = re.search(r"/\*.*?\*/", ra288h, flags=re.S).group(0)
    n3 = re.search(r"/\*.*?\*/", cookd, flags=re.S).group(0)
    n4 = re.search(r"/\*.*?\*/", siprd, flags=re.S).group(0)

    c_ra144 = strip_comments(ra144)
    c_ra288 = strip_comments(ra288h)
    c_cook = strip_comments(cookd)
    c_sipr = strip_comments(siprd)
    c_s16 = strip_comments(sipr16d)

    parts = []
    # --- RA144 ---
    parts.append(fmt_2d("RA144_GAIN_VAL", "i16", parse_2d(extract_body(c_ra144, "ff_gain_val_tab"))))
    parts.append(fmt_1d("RA144_GAIN_EXP", "u8", parse_nums(extract_body(c_ra144, "ff_gain_exp_tab")), 16))
    parts.append(fmt_2d("RA144_CB1_VECTS", "i8", parse_2d(extract_body(c_ra144, "ff_cb1_vects"))))
    parts.append(fmt_2d("RA144_CB2_VECTS", "i8", parse_2d(extract_body(c_ra144, "ff_cb2_vects"))))
    parts.append(fmt_1d("RA144_CB1_BASE", "u16", parse_nums(extract_body(c_ra144, "ff_cb1_base")), 12))
    parts.append(fmt_1d("RA144_CB2_BASE", "u16", parse_nums(extract_body(c_ra144, "ff_cb2_base")), 12))
    parts.append(fmt_1d("RA144_ENERGY_TAB", "i16", parse_nums(extract_body(c_ra144, "ff_energy_tab")), 8))
    for k in range(1, 11):
        parts.append(fmt_1d(f"RA144_LPC_REFL_CB{k}", "i16", parse_nums(extract_body(c_ra144, f"lpc_refl_cb{k}")), 8))

    # --- RA288 ---
    parts.append(fmt_1d("RA288_AMPTABLE", "f32", parse_nums(extract_body(c_ra288, "amptable"), True), 8, True))
    parts.append(fmt_2d("RA288_CODETABLE", "f32", parse_2d(extract_body(c_ra288, "codetable"), True), True))
    parts.append(fmt_1d("RA288_SYN_WINDOW", "f32", parse_nums(extract_body(c_ra288, "syn_window"), True), 6, True))
    parts.append(fmt_1d("RA288_GAIN_WINDOW", "f32", parse_nums(extract_body(c_ra288, "gain_window"), True), 6, True))
    parts.append(fmt_1d("RA288_SYN_BW_TAB", "f32", parse_nums(extract_body(c_ra288, "syn_bw_tab"), True), 6, True))
    parts.append(fmt_1d("RA288_GAIN_BW_TAB", "f32", parse_nums(extract_body(c_ra288, "gain_bw_tab"), True), 5, True))

    # --- COOK ---
    parts.append(fmt_1d("COOK_LFG_SEED_0", "u32", av_lfg_init_seed(0), 8))
    for nm, ty, is_f in [
        ("expbits_tab", "i32", False),
        ("dither_tab", "f32", True),
        ("quant_centroid_tab", "f32", True),
        ("invradix_tab", "i32", False),
        ("kmax_tab", "i32", False),
        ("vd_tab", "i32", False),
        ("vpr_tab", "i32", False),
        ("vhvlcsize_tab", "u32", False),
        ("envelope_quant_index_huffcounts", "u8", False),
        ("envelope_quant_index_huffsyms", "u8", False),
        ("cvh_huffcounts", "u8", False),
        ("cvh_huffsyms0", "u16", False),
        ("cvh_huffsyms1", "u16", False),
        ("cvh_huffsyms2", "u16", False),
        ("cvh_huffsyms3", "u16", False),
        ("cvh_huffsyms4", "u16", False),
        ("cvh_huffsyms5", "u16", False),
        ("cvh_huffsyms6", "u16", False),
        ("ccpl_huffcounts", "u8", False),
        ("ccpl_huffsyms2", "u8", False),
        ("ccpl_huffsyms3", "u8", False),
        ("ccpl_huffsyms4", "u8", False),
        ("ccpl_huffsyms5", "u8", False),
        ("ccpl_huffsyms6", "u8", False),
        ("cplband", "i32", False),
        ("cplscale2", "f32", True),
        ("cplscale3", "f32", True),
        ("cplscale4", "f32", True),
        ("cplscale5", "f32", True),
        ("cplscale6", "f32", True),
    ]:
        b = extract_body(c_cook, nm)
        sname = "COOK_" + nm.upper()
        if "{" in b:
            parts.append(fmt_2d(sname, ty, parse_2d(b, is_f), is_f))
        else:
            parts.append(fmt_1d(sname, ty, parse_nums(b, is_f), 8 if is_f else 12, is_f))

    # --- SIPR & SIPR16K ---
    for src_c, pref in ((c_sipr, "SIPR_"), (c_s16, "SIPR16_")):
        for m in re.finditer(r"static const (float|int8_t|uint8_t|int16_t|uint16_t|int)\s+(\w+)\s*((?:\[[^\]]*\])+)\s*=\s*\{(.*?)\}\s*;", src_c, flags=re.S):
            cty, nm, dims, body = m.group(1), m.group(2), m.group(3), m.group(4)
            is_f = cty == "float"
            ty = {"float": "f32", "int8_t": "i8", "uint8_t": "u8", "int16_t": "i16", "uint16_t": "u16", "int": "i32"}[cty]
            nd = dims.count("[")
            if nd == 1 and "{" not in body:
                vals = parse_nums(body, is_f)
                if vals:
                    dm = re.search(r"\[(\d+)\]", dims)
                    if dm and len(vals) < int(dm.group(1)):
                        vals = vals + ([0.0] if is_f else [0]) * (int(dm.group(1)) - len(vals))
                    parts.append(fmt_1d(pref + nm.upper(), ty, vals, 8 if is_f else 12, is_f))
            elif nd == 2:
                rows = parse_2d(body, is_f)
                if rows and all(len(r) == len(rows[0]) for r in rows):
                    parts.append(fmt_2d(pref + nm.upper(), ty, rows, is_f))

    OUT.write_text(
        f"{n1}\n{n2}\n{n3}\n{n4}\n\n"
        "// Generated by tools/tables/realaudio.py from FFmpeg 9.1 ra144.c, ra288.h, cookdata.h, siprdata.h, sipr16kdata.h.\n\n"
        + "\n\n".join(parts)
        + "\n"
    )
    print(f"GENERATED {OUT} ({len(parts)} tables)")


if __name__ == "__main__":
    main()
