#!/usr/bin/env python3
"""Generate packages/codecs/ac3_eac3_dec/src/tables.silk from FFmpeg 9.1 AC-3/E-AC-3 C sources."""

from pathlib import Path
import re
import sys


CH_MAP = {
    "AV_CH_FRONT_LEFT": 1 << 0,
    "AV_CH_FRONT_RIGHT": 1 << 1,
    "AV_CH_FRONT_CENTER": 1 << 2,
    "AV_CH_LOW_FREQUENCY": 1 << 3,
    "AV_CH_BACK_LEFT": 1 << 4,
    "AV_CH_BACK_RIGHT": 1 << 5,
    "AV_CH_FRONT_LEFT_OF_CENTER": 1 << 6,
    "AV_CH_FRONT_RIGHT_OF_CENTER": 1 << 7,
    "AV_CH_BACK_CENTER": 1 << 8,
    "AV_CH_SIDE_LEFT": 1 << 9,
    "AV_CH_SIDE_RIGHT": 1 << 10,
    "AV_CH_TOP_CENTER": 1 << 11,
    "AV_CH_TOP_FRONT_LEFT": 1 << 12,
    "AV_CH_TOP_FRONT_CENTER": 1 << 13,
    "AV_CH_TOP_FRONT_RIGHT": 1 << 14,
    "AV_CH_TOP_BACK_LEFT": 1 << 15,
    "AV_CH_TOP_BACK_CENTER": 1 << 16,
    "AV_CH_TOP_BACK_RIGHT": 1 << 17,
    "AV_CH_WIDE_LEFT": 1 << 31,
    "AV_CH_WIDE_RIGHT": 1 << 32,
    "AV_CH_SURROUND_DIRECT_LEFT": 1 << 33,
    "AV_CH_SURROUND_DIRECT_RIGHT": 1 << 34,
    "AV_CH_LOW_FREQUENCY_2": 1 << 35,
    "AV_CH_TOP_SIDE_LEFT": 1 << 46,
    "AV_CH_TOP_SIDE_RIGHT": 1 << 47,
    "AV_CH_LAYOUT_SURROUND": (1 << 0) | (1 << 1) | (1 << 2),
    "AV_CH_LAYOUT_2_1": (1 << 0) | (1 << 1) | (1 << 8),
    "AV_CH_LAYOUT_2_2": (1 << 0) | (1 << 1) | (1 << 9) | (1 << 10),
    "AV_CH_LAYOUT_QUAD": (1 << 0) | (1 << 1) | (1 << 4) | (1 << 5),
    "AV_CH_LAYOUT_STEREO": (1 << 0) | (1 << 1),
    "AV_CH_LAYOUT_MONO": (1 << 2),
}


def eval_ch(expr: str) -> int:
    s = expr.strip()
    for k, v in sorted(CH_MAP.items(), key=lambda kv: -len(kv[0])):
        s = re.sub(rf"\b{k}\b", str(v), s)
    return eval(s, {"__builtins__": {}}, {})


def extract_block(text: str, anchor: str) -> str:
    idx = text.index(anchor)
    brace = text.index("{", idx)
    depth = 1
    i = brace + 1
    while i < len(text) and depth > 0:
        if text[i] == "{":
            depth += 1
        elif text[i] == "}":
            depth -= 1
        i += 1
    return text[brace + 1 : i - 1]


def strip_comments(text: str) -> str:
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    text = re.sub(r"//[^\n]*", "", text)
    return text


def ints(text: str) -> list[int]:
    return [int(x, 0) for x in re.findall(r"-?0[xX][0-9a-fA-F]+|-?\d+", strip_comments(text))]


def floats(text: str) -> list[str]:
    clean = strip_comments(text)
    toks = re.findall(r"-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?[fF]?", clean)
    out = []
    for t in toks:
        v = float(t.rstrip("fF"))
        out.append(repr(v) if ("." in t or "e" in t.lower()) else f"{v:.1f}")
    return out


def fmt_1d(name: str, ty: str, vals: list, per_line: int = 16) -> str:
    rows = []
    for i in range(0, len(vals), per_line):
        rows.append("  " + ", ".join(str(x) for x in vals[i : i + per_line]) + ",")
    return f"pub const {name}: [{len(vals)}]{ty} = {{\n" + "\n".join(rows) + "\n}"


def parse_2d_ints(text: str) -> list[list[int]]:
    clean = strip_comments(text)
    return [ints(m.group(1)) for m in re.finditer(r"\{([^{}]+)\}", clean)]


def fmt_2d(name: str, ty: str, rows: list[list], width: int) -> str:
    out = [f"pub const {name}: [{len(rows)}][{width}]{ty} = {{"]
    for r in rows:
        padded = list(r) + [0] * (width - len(r))
        out.append("  { " + ", ".join(str(x) for x in padded) + " },")
    out.append("}")
    return "\n".join(out)


def fmt_3d_u8(name: str, rows: list[list[list[int]]]) -> str:
    d0, d1, d2 = len(rows), len(rows[0]), len(rows[0][0])
    out = [f"pub const {name}: [{d0}][{d1}][{d2}]u8 = {{"]
    for r in rows:
        inner = ", ".join("{ " + ", ".join(str(x) for x in c) + " }" for c in r)
        out.append(f"  {{ {inner} }},")
    out.append("}")
    return "\n".join(out)


def main() -> int:
    ff = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache/silk-ffmpeg/ffmpeg-9.1"
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("packages/codecs/ac3_eac3_dec/src/tables.silk")

    ac3_c = (ff / "libavcodec/ac3.c").read_text(encoding="utf-8")
    ac3tab_c = (ff / "libavcodec/ac3tab.c").read_text(encoding="utf-8")
    ac3dec_data_c = (ff / "libavcodec/ac3dec_data.c").read_text(encoding="utf-8")
    eac3_data_c = (ff / "libavcodec/eac3_data.c").read_text(encoding="utf-8")

    parts = [
        "/*",
        " * AC-3 and E-AC-3 decoder tables",
        " * Copyright (c) 2000 Fabrice Bellard",
        " * Copyright (c) 2007 Bartlomiej Wolowiec <bartek.wolowiec@gmail.com>",
        " * Copyright (c) 2007 Justin Ruggles <justin.ruggles@gmail.com>",
        " *",
        " * This file is part of FFmpeg.",
        " *",
        " * FFmpeg is free software; you can redistribute it and/or",
        " * modify it under the terms of the GNU Lesser General Public",
        " * License as published by the Free Software Foundation; either",
        " * version 2.1 of the License, or (at your option) any later version.",
        " *",
        " * FFmpeg is distributed in the hope that it will be useful,",
        " * but WITHOUT ANY WARRANTY; without even the implied warranty of",
        " * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU",
        " * Lesser General Public License for more details.",
        " *",
        " * You should have received a copy of the GNU Lesser General Public",
        " * License along with FFmpeg; if not, write to the Free Software",
        " * Foundation, Inc., 51 Franklin Street, Fifth Floor, Boston, MA 02110-1301 USA",
        " */",
        "",
        "// Generated from libavcodec/{ac3,ac3tab,ac3dec_data,eac3_data}.c (FFmpeg 9.1) by tools/tables/ac3_dec.py. Do not edit.",
        "",
    ]

    # From ac3.c
    parts.append(fmt_1d("AC3_BAND_START_TAB", "u8", ints(extract_block(ac3_c, "ff_ac3_band_start_tab[")), 16))
    parts.append(fmt_1d("AC3_BIN_TO_BAND_TAB", "u8", ints(extract_block(ac3_c, "ff_ac3_bin_to_band_tab[")), 16))
    parts.append(fmt_1d("AC3_LOG_ADD_TAB", "u8", ints(extract_block(ac3_c, "ac3_log_add_tab[")), 16))
    parts.append(fmt_2d("AC3_HEARING_THRESHOLD_TAB", "i16", parse_2d_ints(extract_block(ac3_c, "ac3_hearing_threshold_tab[")), 3))

    # From ac3tab.c
    parts.append(fmt_2d("AC3_FRAME_SIZE_TAB", "u16", parse_2d_ints(extract_block(ac3tab_c, "ff_ac3_frame_size_tab[")), 3))
    parts.append(fmt_1d("AC3_CHANNELS_TAB", "u8", ints(extract_block(ac3tab_c, "ff_ac3_channels_tab[")), 8))

    # dec_channel_map [8][2][6]
    ac3tab_h = (ff / "libavcodec/ac3tab.h").read_text(encoding="utf-8")
    cm_body = re.search(r"#define COMMON_CHANNEL_MAP\s*\\\s*(.*?)\n\n", ac3tab_h, flags=re.S).group(1).replace("\\\n", "\n")
    dcm_blk = strip_comments(extract_block(ac3tab_c, "ff_ac3_dec_channel_map[").replace("COMMON_CHANNEL_MAP", cm_body))
    dcm_rows = []
    i = 0
    while i < len(dcm_blk):
        if dcm_blk[i] == "{":
            j = i + 1
            d = 1
            while j < len(dcm_blk) and d > 0:
                if dcm_blk[j] == "{":
                    d += 1
                elif dcm_blk[j] == "}":
                    d -= 1
                j += 1
            sub = parse_2d_ints(dcm_blk[i + 1 : j - 1])
            padded_sub = [r + [0] * (6 - len(r)) for r in sub]
            dcm_rows.append(padded_sub)
            i = j
        else:
            i += 1
    assert len(dcm_rows) == 8, len(dcm_rows)
    parts.append(fmt_3d_u8("AC3_DEC_CHANNEL_MAP", dcm_rows))

    parts.append(fmt_1d("AC3_SAMPLE_RATE_TAB", "i32", ints(extract_block(ac3tab_c, "ff_ac3_sample_rate_tab[")), 4))
    parts.append(fmt_1d("AC3_BITRATE_TAB", "u16", ints(extract_block(ac3tab_c, "ff_ac3_bitrate_tab[")), 10))
    parts.append(fmt_1d("AC3_REMATRIX_BAND_TAB", "u8", ints(extract_block(ac3tab_c, "ff_ac3_rematrix_band_tab[")), 5))
    parts.append(fmt_1d("EAC3_DEFAULT_CPL_BAND_STRUCT", "u8", ints(extract_block(ac3tab_c, "ff_eac3_default_cpl_band_struct[")), 18))
    parts.append(fmt_1d("AC3_BAP_TAB", "u8", ints(extract_block(ac3tab_c, "ff_ac3_bap_tab[")), 16))
    parts.append(fmt_1d("AC3_SLOW_DECAY_TAB", "i32", ints(extract_block(ac3tab_c, "ff_ac3_slow_decay_tab[")), 4))
    parts.append(fmt_1d("AC3_FAST_DECAY_TAB", "i32", ints(extract_block(ac3tab_c, "ff_ac3_fast_decay_tab[")), 4))
    parts.append(fmt_1d("AC3_SLOW_GAIN_TAB", "i32", ints(extract_block(ac3tab_c, "ff_ac3_slow_gain_tab[")), 4))
    parts.append(fmt_1d("AC3_DB_PER_BIT_TAB", "i32", ints(extract_block(ac3tab_c, "ff_ac3_db_per_bit_tab[")), 4))
    parts.append(fmt_1d("AC3_FLOOR_TAB", "i32", [x - 65536 if x >= 32768 else x for x in ints(extract_block(ac3tab_c, "ff_ac3_floor_tab["))], 8))
    parts.append(fmt_1d("AC3_FAST_GAIN_TAB", "i32", ints(extract_block(ac3tab_c, "ff_ac3_fast_gain_tab[")), 8))

    # gain levels (compute exact C macros LEVEL_PLUS_3DB = M_SQRT2, etc.)
    lvl_map = {
        "LEVEL_PLUS_3DB": 1.41421356237309504880,
        "LEVEL_PLUS_1POINT5DB": 1.18920711500272106671,
        "LEVEL_ONE": 1.0,
        "LEVEL_UNITY": 1.0,
        "LEVEL_MINUS_1POINT5DB": 0.84089641525371454303,
        "LEVEL_MINUS_3DB": 0.70710678118654752440,
        "LEVEL_MINUS_4POINT5DB": 0.59460355750136053335,
        "LEVEL_MINUS_6DB": 0.5,
        "LEVEL_MINUS_9DB": 0.35355339059327379,
        "LEVEL_ZERO": 0.0,
    }
    gl_blk = strip_comments(extract_block(ac3tab_c, "ff_ac3_gain_levels["))
    gl_toks = [t.strip() for t in gl_blk.split(",") if t.strip()]
    gl_vals = [f"{lvl_map[t]:.9g}" if t != "LEVEL_ZERO" else "0.0" for t in gl_toks]
    parts.append(fmt_1d("AC3_GAIN_LEVELS", "f32", gl_vals, 9))

    # custom channel map locations [16][2]u64
    ccml_blk = strip_comments(extract_block(ac3tab_c, "ff_eac3_custom_channel_map_locations["))
    ccml_rows = []
    for m in re.finditer(r"\{([^{}]+)\}", ccml_blk):
        a, b = [x.strip() for x in m.group(1).split(",", 1)]
        ccml_rows.append([int(a), eval_ch(b)])
    parts.append(fmt_2d("EAC3_CUSTOM_CHANNEL_MAP_LOCATIONS", "u64", [[f"{r[0]}u64", f"0x{r[1]:X}u64"] for r in ccml_rows], 2))

    # From ac3dec_data.c
    parts.append(fmt_2d("AC3_UNGROUP_3_IN_5", "u8", parse_2d_ints(extract_block(ac3dec_data_c, "ff_ac3_ungroup_3_in_5_bits_tab[32][3] =")), 3))
    parts.append(fmt_1d("AC3_QUANTIZATION_TAB", "u8", ints(extract_block(ac3dec_data_c, "ff_ac3_quantization_tab[16] =")), 16))

    # Handle 3D [8][5][2]
    dc_blk = strip_comments(extract_block(ac3dec_data_c, "ff_ac3_default_coeffs[8][5][2] ="))
    dc3 = []
    i = 0
    while i < len(dc_blk):
        if dc_blk[i] == "{":
            j = i + 1
            d = 1
            while j < len(dc_blk) and d > 0:
                if dc_blk[j] == "{":
                    d += 1
                elif dc_blk[j] == "}":
                    d -= 1
                j += 1
            sub = parse_2d_ints(dc_blk[i + 1 : j - 1])
            while len(sub) < 5:
                sub.append([0, 0])
            dc3.append(sub)
            i = j
        else:
            i += 1
    assert len(dc3) == 8
    parts.append(fmt_3d_u8("AC3_DEFAULT_COEFFS", dc3))

    parts.append(fmt_1d("EAC3_HEBAP_TAB", "u8", ints(extract_block(ac3dec_data_c, "ff_eac3_hebap_tab[64] =")), 16))
    parts.append(fmt_1d("EAC3_DEFAULT_SPX_BAND_STRUCT", "u8", ints(extract_block(ac3dec_data_c, "ff_eac3_default_spx_band_struct[17] =")), 17))
    parts.append(fmt_1d("EAC3_GAIN_LEVELS_LFE", "f32", floats(extract_block(ac3dec_data_c, "ff_eac3_gain_levels_lfe[32] =")), 8))

    # Precomputed static AC-3 tables (matching ac3_init_static)
    def sym_dequant(code: int, levels: int) -> int:
        # C signed truncation toward zero
        num = (code - (levels >> 1)) * (1 << 24)
        return int(num / levels)

    u7 = [[i // 25, (i % 25) // 5, (i % 25) % 5] for i in range(128)]
    u5 = parse_2d_ints(extract_block(ac3dec_data_c, "ff_ac3_ungroup_3_in_5_bits_tab[32][3] ="))
    parts.append(fmt_2d("AC3_UNGROUP_3_IN_7", "u8", u7, 3))
    parts.append(fmt_2d("AC3_BAP1_MANTISSAS", "i32", [[sym_dequant(u5[i][k], 3) for k in range(3)] for i in range(32)], 3))
    parts.append(fmt_2d("AC3_BAP2_MANTISSAS", "i32", [[sym_dequant(u7[i][k], 5) for k in range(3)] for i in range(128)], 3))
    parts.append(fmt_1d("AC3_BAP3_MANTISSAS", "i32", [sym_dequant(i, 7) for i in range(7)] + [0], 8))
    parts.append(fmt_2d("AC3_BAP4_MANTISSAS", "i32", [[sym_dequant(i // 11, 11), sym_dequant(i % 11, 11)] for i in range(128)], 2))
    parts.append(fmt_1d("AC3_BAP5_MANTISSAS", "i32", [sym_dequant(i, 15) for i in range(15)] + [0], 8))

    # From eac3_data.c
    parts.append(fmt_1d("EAC3_BITS_VS_HEBAP", "u8", ints(extract_block(eac3_data_c, "ff_eac3_bits_vs_hebap[")), 10))
    parts.append(fmt_1d("EAC3_GAQ_REMAP_1", "i16", ints(extract_block(eac3_data_c, "ff_eac3_gaq_remap_1[")), 12))
    parts.append(fmt_2d("EAC3_GAQ_REMAP_2_4_A", "i16", parse_2d_ints(extract_block(eac3_data_c, "ff_eac3_gaq_remap_2_4_a[")), 2))
    parts.append(fmt_2d("EAC3_GAQ_REMAP_2_4_B", "i16", parse_2d_ints(extract_block(eac3_data_c, "ff_eac3_gaq_remap_2_4_b[")), 2))
    exp_blk = extract_block(eac3_data_c, "ff_eac3_frm_expstr[")
    for k, v in [("EXP_REUSE", "0"), ("EXP_D15", "1"), ("EXP_D25", "2"), ("EXP_D45", "3")]:
        exp_blk = re.sub(rf"\b{k}\b", v, exp_blk)
    parts.append(fmt_2d("EAC3_FRM_EXPSTR", "u8", parse_2d_ints(exp_blk), 6))

    spx_blk = strip_comments(extract_block(eac3_data_c, "ff_eac3_spx_atten_tab["))
    spx_rows = [floats(m.group(1)) for m in re.finditer(r"\{([^{}]+)\}", spx_blk)]
    parts.append(fmt_2d("EAC3_SPX_ATTEN_TAB", "f32", spx_rows, 3))

    # Flatten vq_hebap1..7 into one compact array + offsets (zero-padded to declared C sizes)
    vq_sizes = {1: 4, 2: 8, 3: 16, 4: 32, 5: 128, 6: 256, 7: 512}
    vq_offs = [0]
    vq_rows = []
    for k in range(1, 8):
        r = parse_2d_ints(extract_block(eac3_data_c, f"vq_hebap{k}["))
        while len(r) < vq_sizes[k]:
            r.append([0, 0, 0, 0, 0, 0])
        vq_offs.append(len(vq_rows))
        vq_rows.extend(r)
    parts.append(fmt_1d("EAC3_VQ_OFFSETS", "usize", vq_offs, 8))
    parts.append(fmt_2d("EAC3_MANTISSA_VQ", "i16", vq_rows, 6))

    # Channel layout tab (match ff_ac3_channel_layout_tab)
    parts.append(
        "pub const AC3_CHANNEL_LAYOUT_TAB: [8]u64 = {\n"
        "  0x3u64, 0x4u64, 0x3u64, 0x7u64, 0x103u64, 0x107u64, 0x603u64, 0x607u64,\n"
        "}"
    )

    out.write_text("\n\n".join(parts) + "\n", encoding="utf-8")
    print(f"Wrote {out} ({len(vq_rows)} VQ rows)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
