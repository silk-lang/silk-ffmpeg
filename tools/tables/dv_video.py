#!/usr/bin/env python3
"""Generate packages/codecs/dv_video/src/dv_tables.silk from FFmpeg 9.1 sources."""
import re
import sys
from pathlib import Path

FFMPEG = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache/silk-ffmpeg/ffmpeg-9.1"
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("packages/codecs/dv_video/src/dv_tables.silk")


def read_ints(src: str, name: str) -> list[int]:
    m = re.search(rf"\b{re.escape(name)}\b[^=]*=\s*\{{(.*?)\}};", src, re.S)
    if not m:
        raise ValueError(f"Array {name} not found")
    body = re.sub(r"/\*.*?\*/", "", m.group(1), flags=re.S)
    body = re.sub(r"//[^\n]*", "", body)
    return [int(tok, 0) for tok in re.findall(r"-?(?:0x[0-9a-fA-F]+|\d+)", body)]


def read_nested_2d(src: str, name: str) -> list[list[int]]:
    m = re.search(rf"\b{re.escape(name)}\b[^=]*=\s*\{{(.*?)\n\}};", src, re.S)
    if not m:
        raise ValueError(f"2D array {name} not found")
    body = re.sub(r"/\*.*?\*/", "", m.group(1), flags=re.S)
    body = re.sub(r"//[^\n]*", "", body)
    rows = []
    for rm in re.finditer(r"\{([^{}]+)\}", body):
        rows.append([int(tok, 0) for tok in re.findall(r"-?(?:0x[0-9a-fA-F]+|\d+)", rm.group(1))])
    return rows


def fmt_arr(vals: list[int], per_line: int = 16) -> str:
    lines = []
    for i in range(0, len(vals), per_line):
        lines.append("  " + ", ".join(str(v) for v in vals[i : i + per_line]) + ",")
    return "\n".join(lines)


def fmt_2d(rows: list[list[int]], per_line: int = 16) -> str:
    out = []
    for r in rows:
        if len(r) <= per_line:
            out.append("  { " + ", ".join(str(v) for v in r) + " },")
        else:
            out.append("  {\n" + "\n".join("    " + ", ".join(str(v) for v in r[i : i + per_line]) + "," for i in range(0, len(r), per_line)) + "\n  },")
    return "\n".join(out)


def build_dv_rl_vlc(vlc_len, vlc_run, vlc_level):
    """Exact match to ff_vlc_init_from_lengths(..., 10, ...) in libavcodec/dvdec.c:dv_init_static."""
    # Expand signed entries
    entries = []  # (len8, run, level)
    for l, r, v in zip(vlc_len, vlc_run, vlc_level):
        if v:
            entries.append((l + 1, r, v))
            entries.append((l + 1, r, -v))
        else:
            entries.append((l, r, 0))
    # Build canonical MSB-first VLC codes matching ff_vlc_init_from_lengths (bits=10)
    # Wait: assign codes by order in entries (ff_dv_vlc_len is already sorted non-decreasing!)
    # Double check non-decreasing:
    codes = []
    code = 0
    for idx, (ln, r, v) in enumerate(entries):
        assert ln <= 16
        codes.append((code, ln, idx, r, v))
        code += 1 << (32 - ln)
    assert code == (1 << 32), f"code did not wrap cleanly: {hex(code)}"

    # Two-level table, root bits = 10
    root_bits = 10
    root_size = 1 << root_bits
    table = [(0, 0, 0)] * root_size  # (len8, run, level)
    sub_tables = []
    # Group entries sharing root prefix if len > root_bits
    i = 0
    while i < len(codes):
        c, ln, idx, r, v = codes[i]
        prefix = c >> (32 - root_bits)
        if ln <= root_bits:
            span = 1 << (root_bits - ln)
            for k in range(span):
                table[prefix + k] = (ln, r + 1, v)
            i += 1
        else:
            # Find all codes with this prefix
            j = i
            max_len = ln
            while j < len(codes) and (codes[j][0] >> (32 - root_bits)) == prefix:
                if codes[j][1] > max_len:
                    max_len = codes[j][1]
                j += 1
            sub_bits = max_len - root_bits
            sub_off = len(table) + len(sub_tables)
            table[prefix] = (-sub_bits, 0, sub_off)
            sub = [(0, 0, 0)] * (1 << sub_bits)
            for m in range(i, j):
                cm, lnm, idxm, rm, vm = codes[m]
                sub_idx = (cm >> (32 - root_bits - sub_bits)) & ((1 << sub_bits) - 1)
                span = 1 << (root_bits + sub_bits - lnm)
                for k in range(span):
                    sub[sub_idx + k] = (lnm, rm + 1, vm)
            sub_tables.extend(sub)
            i = j
    full = table + sub_tables
    return full


def main():
    dvdata = (FFMPEG / "libavcodec/dvdata.c").read_text()
    dvdec = (FFMPEG / "libavcodec/dvdec.c").read_text()
    dvenc = (FFMPEG / "libavcodec/dvenc.c").read_text()

    zz248 = read_ints(dvdata, "ff_dv_zigzag248_direct")
    qshifts = read_nested_2d(dvdata, "ff_dv_quant_shifts")
    qoff = read_ints(dvdata, "ff_dv_quant_offset")
    vlc_len = read_ints(dvdata, "ff_dv_vlc_len")
    vlc_run = read_ints(dvdata, "ff_dv_vlc_run")
    vlc_level = read_ints(dvdata, "ff_dv_vlc_level")

    iw88 = read_ints(dvdec, "dv_iweight_88")
    iw248 = read_ints(dvdec, "dv_iweight_248")
    iw1080y = read_ints(dvdec, "dv_iweight_1080_y")
    iw1080c = read_ints(dvdec, "dv_iweight_1080_c")
    iw720y = read_ints(dvdec, "dv_iweight_720_y")
    iw720c = read_ints(dvdec, "dv_iweight_720_c")
    qstep_dec = read_ints(dvdec, "dv100_qstep")

    w88 = read_ints(dvenc, "dv_weight_88")
    w248 = read_ints(dvenc, "dv_weight_248")
    w1080 = read_nested_2d(dvenc, "dv_weight_1080")
    w720 = read_nested_2d(dvenc, "dv_weight_720")
    qstep_inv = read_ints(dvenc, "dv100_qstep_inv")

    # Build dv100_qlevels directly matching DV100_MAKE_QLEVEL macros in dvenc.c:307
    m = re.search(r"dv100_qlevels\[DV100_NUM_QLEVELS\]\s*=\s*\{(.*?)\};", dvenc, re.S)
    qlevels = [(int(a) << 2) | int(b) for a, b in re.findall(r"DV100_MAKE_QLEVEL\(\s*(\d+)\s*,\s*(\d+)\s*\)", m.group(1))]
    assert len(qlevels) == 31

    # Build RL_VLC table (len8, run, level)
    rl_vlc = build_dv_rl_vlc(vlc_len, vlc_run, vlc_level)
    assert len(rl_vlc) == 1664, f"Expected 1664 RL_VLC entries, got {len(rl_vlc)}"

    # Build CONFIG_SMALL encoding VLC map (15 x 23) matching dv_tablegen.h
    RUN_SZ, LEV_SZ = 15, 23
    enc_vlc = [[0] * LEV_SZ for _ in range(RUN_SZ)]
    enc_sz = [[0] * LEV_SZ for _ in range(RUN_SZ)]
    code = 0
    for ln, r, v in zip(vlc_len, vlc_run, vlc_level):
        cur = code >> (32 - ln)
        code += 1 << (32 - ln)
        if r >= RUN_SZ or v >= LEV_SZ:
            continue
        if enc_sz[r][v] != 0:
            continue
        enc_vlc[r][v] = cur << (1 if v else 0)
        enc_sz[r][v] = ln + (1 if v else 0)
    for r in range(RUN_SZ):
        for v in range(1, LEV_SZ):
            if enc_sz[r][v] == 0:
                enc_vlc[r][v] = enc_vlc[0][v] | (enc_vlc[r - 1][0] << enc_sz[0][v])
                enc_sz[r][v] = enc_sz[r - 1][0] + enc_sz[0][v]

    # Note: pack RL_VLC as struct { len: i8, run: u8, level: i16 }
    out = [
        "/*",
        " * Constants for DV codec",
        " * Copyright (c) 2002 Fabrice Bellard",
        " * Copyright (c) 2003 Roman Shaposhnik",
        " * Copyright (c) 2004 Roman Shaposhnik",
        " * Copyright (c) 2006 Daniel Maas <dmaas@maasdigital.com>",
        " * Copyright (c) 2010 Reimar Döffinger <Reimar.Doeffinger@gmx.de>",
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
        "// Generated by tools/tables/dv_video.py from FFmpeg 9.1 libavcodec/{dvdata,dvdec,dvenc}.c and dv_tablegen.h.",
        "",
        "pub const DV_RL_VLC_ROOT_BITS: u32 = 10",
        "pub const DV_VLC_MAP_RUN_SIZE: usize = 15",
        "pub const DV_VLC_MAP_LEV_SIZE: usize = 23",
        "",
        "pub struct DvRlVlc { pub len: i8, pub run: u8, pub level: i16 }",
        "",
        f"pub const DV_ZIGZAG248_DIRECT: [64]u8 = {{\n{fmt_arr(zz248, 8)}\n}}",
        f"pub const DV_QUANT_SHIFTS: [22][4]u8 = {{\n{fmt_2d(qshifts)}\n}}",
        f"pub const DV_QUANT_OFFSET: [4]u8 = {{ {', '.join(str(v) for v in qoff)} }}",
        f"pub const DV_IWEIGHT_88: [64]u16 = {{\n{fmt_arr(iw88, 8)}\n}}",
        f"pub const DV_IWEIGHT_248: [64]u16 = {{\n{fmt_arr(iw248, 8)}\n}}",
        f"pub const DV_IWEIGHT_1080_Y: [64]u16 = {{\n{fmt_arr(iw1080y, 8)}\n}}",
        f"pub const DV_IWEIGHT_1080_C: [64]u16 = {{\n{fmt_arr(iw1080c, 8)}\n}}",
        f"pub const DV_IWEIGHT_720_Y: [64]u16 = {{\n{fmt_arr(iw720y, 8)}\n}}",
        f"pub const DV_IWEIGHT_720_C: [64]u16 = {{\n{fmt_arr(iw720c, 8)}\n}}",
        f"pub const DV100_QSTEP_DEC: [16]u8 = {{ {', '.join(str(v) for v in qstep_dec)} }}",
        f"pub const DV_WEIGHT_88: [64]i32 = {{\n{fmt_arr(w88, 8)}\n}}",
        f"pub const DV_WEIGHT_248: [64]i32 = {{\n{fmt_arr(w248, 8)}\n}}",
        f"pub const DV_WEIGHT_1080: [2][64]i32 = {{\n{fmt_2d(w1080, 8)}\n}}",
        f"pub const DV_WEIGHT_720: [2][64]i32 = {{\n{fmt_2d(w720, 8)}\n}}",
        f"pub const DV100_QLEVELS: [31]u8 = {{\n{fmt_arr(qlevels, 16)}\n}}",
        f"pub const DV100_QSTEP_INV: [16]i32 = {{\n{fmt_arr(qstep_inv, 8)}\n}}",
        "pub const DV_ENC_VLC: [15][23]u32 = {",
        fmt_2d(enc_vlc, 12),
        "}",
        "pub const DV_ENC_SIZE: [15][23]u8 = {",
        fmt_2d(enc_sz, 23),
        "}",
        "pub const DV_RL_VLC: [1664]DvRlVlc = {",
    ]
    for i in range(0, len(rl_vlc), 6):
        chunk = rl_vlc[i : i + 6]
        out.append("  " + ", ".join(f"{{ {ln}, {r}, {v} }}" for ln, r, v in chunk) + ",")
    out.append("}")
    out.append("")
    OUT.write_text("\n".join(out))
    print(f"Wrote {OUT}: vlc_entries={len(vlc_len)} rl_vlc={len(rl_vlc)} enc_map={RUN_SZ}x{LEV_SZ}")


if __name__ == "__main__":
    main()
