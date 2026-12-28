#!/usr/bin/env python3
"""Generate packages/codecs/h263_h261/src/data_tables.silk from FFmpeg 9.1 C sources."""

import os
import re
import sys

def read_file(path):
    with open(path, "r", encoding="utf-8") as f:
        return f.read()

def extract_array_body(src, name):
    m = re.search(rf'\b{re.escape(name)}\s*(?:\[[^\]]*\]\s*)+=\s*\{{', src)
    if not m:
        raise ValueError(f"array {name} not found")
    start = m.end()
    depth = 1
    i = start
    while i < len(src) and depth > 0:
        if src[i] == '{':
            depth += 1
        elif src[i] == '}':
            depth -= 1
        i += 1
    body = src[start:i-1]
    body = re.sub(r'/\*.*?\*/', '', body, flags=re.S)
    body = re.sub(r'//.*', '', body)
    return body

def ints(body):
    return [int(x, 0) for x in re.findall(r'-?(?:0x[0-9a-fA-F]+|\d+)', body)]

def pairs(body):
    out = []
    for m in re.finditer(r'\{\s*(-?(?:0x[0-9a-fA-F]+|\d+))\s*,\s*(-?(?:0x[0-9a-fA-F]+|\d+))\s*\}', body):
        out.append((int(m.group(1), 0), int(m.group(2), 0)))
    return out

def fmt_1d(name, ty, vals, per_line=16):
    lines = [f"pub const {name}: [{len(vals)}]{ty} = {{"]
    for i in range(0, len(vals), per_line):
        chunk = ", ".join(str(v) for v in vals[i:i+per_line])
        lines.append(f"  {chunk},")
    lines.append("}")
    return "\n".join(lines)

def fmt_2d_pairs(name, ty, vals, per_line=8):
    lines = [f"pub const {name}: [{len(vals)}][2]{ty} = {{"]
    for i in range(0, len(vals), per_line):
        chunk = ", ".join(f"{{ {a}, {b} }}" for a, b in vals[i:i+per_line])
        lines.append(f"  {chunk},")
    lines.append("}")
    return "\n".join(lines)

def main():
    if len(sys.argv) != 2:
        print("usage: h263_h261.py <path-to-ffmpeg-9.1>", file=sys.stderr)
        sys.exit(2)
    ff = sys.argv[1]
    h261 = read_file(os.path.join(ff, "libavcodec/h261data.c"))
    h263 = read_file(os.path.join(ff, "libavcodec/h263data.c"))
    h263dsp = read_file(os.path.join(ff, "libavcodec/h263dsp.c"))
    h263enc = read_file(os.path.join(ff, "libavcodec/ituh263enc.c"))

    # Pad ff_h263_format to 8 entries as in C.
    h263_fmt = pairs(extract_array_body(h263, "ff_h263_format"))
    while len(h263_fmt) < 8:
        h263_fmt.append((0, 0))

    # Extract 2 rows of ff_modified_quant_tab.
    mq_body = extract_array_body(h263, "ff_modified_quant_tab")
    mq_rows = [ints(m.group(1)) for m in re.finditer(r'\{([^}]+)\}', mq_body)]
    assert len(mq_rows) == 2 and len(mq_rows[0]) == 32 and len(mq_rows[1]) == 32

    # mtype_map symbolic values matching h261.h / mpegutils.h.
    # MB_TYPE_INTRA4x4=0x0002, MB_TYPE_16x16=0x0008, MB_TYPE_QUANT=0x1000, MB_TYPE_CBP=0x2000, MB_TYPE_H261_FIL=0x8000 (local flag)
    h261_mtype_map = [
        0x0002,
        0x0002 | 0x1000,
        0x2000,
        0x2000 | 0x1000,
        0x0008,
        0x0008 | 0x2000,
        0x0008 | 0x2000 | 0x1000,
        0x0008 | 0x8000,
        0x0008 | 0x8000 | 0x2000,
        0x0008 | 0x8000 | 0x2000 | 0x1000,
    ]

    parts = [
"""/*
 * copyright (c) 2002-2004 Michael Niedermayer <michaelni@gmx.at>
 * copyright (c) 2004 Maarten Daniels
 *
 * This file is part of FFmpeg.
 *
 * FFmpeg is free software; you can redistribute it and/or
 * modify it under the terms of the GNU Lesser General Public
 * License as published by the Free Software Foundation; either
 * version 2.1 of the License, or (at your option) any later version.
 *
 * FFmpeg is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU
 * Lesser General Public License for more details.
 *
 * You should have received a copy of the GNU Lesser General Public
 * License along with FFmpeg; if not, write to the Free Software
 * Foundation, Inc., 51 Franklin Street, Fifth Floor, Boston, MA 02110-1301 USA
 */

/*
 * H.263+ tables
 *
 * This file is part of FFmpeg.
 *
 * FFmpeg is free software; you can redistribute it and/or
 * modify it under the terms of the GNU Lesser General Public
 * License as published by the Free Software Foundation; either
 * version 2.1 of the License, or (at your option) any later version.
 *
 * FFmpeg is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU
 * Lesser General Public License for more details.
 *
 * You should have received a copy of the GNU Lesser General Public
 * License along with FFmpeg; if not, write to the Free Software
 * Foundation, Inc., 51 Franklin Street, Fifth Floor, Boston, MA 02110-1301 USA
 */

/*
 * H.263/MPEG-4 DSP functions
 * Copyright (c) 2002-2004 Michael Niedermayer <michaelni@gmx.at>
 *
 * This file is part of FFmpeg.
 *
 * FFmpeg is free software; you can redistribute it and/or
 * modify it under the terms of the GNU Lesser General Public
 * License as published by the Free Software Foundation; either
 * version 2.1 of the License, or (at your option) any later version.
 *
 * FFmpeg is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU
 * Lesser General Public License for more details.
 *
 * You should have received a copy of the GNU Lesser General Public
 * License along with FFmpeg; if not, write to the Free Software
 * Foundation, Inc., 51 Franklin Street, Fifth Floor, Boston, MA 02110-1301 USA
 */

// Generated by tools/tables/h263_h261.py from FFmpeg 9.1 libavcodec/{h261data,h263data,h263dsp,ituh263enc}.c.
//! Static VLC and quantization tables for H.261, H.263, H.263+, and FLV video.
""",
        fmt_1d("H261_MBA_CODE", "u8", ints(extract_array_body(h261, "ff_h261_mba_code")), 16),
        fmt_1d("H261_MBA_BITS", "u8", ints(extract_array_body(h261, "ff_h261_mba_bits")), 16),
        fmt_1d("H261_MTYPE_CODE", "u8", ints(extract_array_body(h261, "ff_h261_mtype_code")), 10),
        fmt_1d("H261_MTYPE_BITS", "u8", ints(extract_array_body(h261, "ff_h261_mtype_bits")), 10),
        fmt_1d("H261_MTYPE_MAP", "u16", h261_mtype_map, 10),
        fmt_2d_pairs("H261_MV_TAB", "u8", pairs(extract_array_body(h261, "ff_h261_mv_tab")), 8),
        fmt_2d_pairs("H261_CBP_TAB", "u8", pairs(extract_array_body(h261, "ff_h261_cbp_tab")), 8),
        fmt_2d_pairs("H261_TCOEFF_VLC", "u16", pairs(extract_array_body(h261, "ff_h261_tcoeff_vlc")), 8),
        fmt_1d("H261_TCOEFF_LEVEL", "u8", ints(extract_array_body(h261, "ff_h261_tcoeff_level")), 16),
        fmt_1d("H261_TCOEFF_RUN", "u8", ints(extract_array_body(h261, "ff_h261_tcoeff_run")), 16),
        fmt_1d("H263_INTRA_MCBPC_CODE", "u8", ints(extract_array_body(h263, "ff_h263_intra_MCBPC_code")), 9),
        fmt_1d("H263_INTRA_MCBPC_BITS", "u8", ints(extract_array_body(h263, "ff_h263_intra_MCBPC_bits")), 9),
        fmt_1d("H263_INTER_MCBPC_CODE", "u8", ints(extract_array_body(h263, "ff_h263_inter_MCBPC_code")), 14),
        fmt_1d("H263_INTER_MCBPC_BITS", "u8", ints(extract_array_body(h263, "ff_h263_inter_MCBPC_bits")), 14),
        fmt_2d_pairs("H263_MBTYPE_B_TAB", "u8", pairs(extract_array_body(h263, "ff_h263_mbtype_b_tab")), 8),
        fmt_2d_pairs("CBPC_B_TAB", "u8", pairs(extract_array_body(h263, "ff_cbpc_b_tab")), 4),
        fmt_2d_pairs("H263_CBPY_TAB", "u8", pairs(extract_array_body(h263, "ff_h263_cbpy_tab")), 8),
        fmt_2d_pairs("H263_MV_TAB", "u8", pairs(extract_array_body(h263, "ff_mvtab")), 8),
        fmt_2d_pairs("H263_INTER_VLC", "u16", pairs(extract_array_body(h263, "ff_inter_vlc")), 8),
        fmt_1d("H263_INTER_LEVEL", "u8", ints(extract_array_body(h263, "ff_inter_level")), 16),
        fmt_1d("H263_INTER_RUN", "u8", ints(extract_array_body(h263, "ff_inter_run")), 16),
        fmt_2d_pairs("H263_INTRA_AIC_VLC", "u16", pairs(extract_array_body(h263, "intra_vlc_aic")), 8),
        fmt_1d("H263_INTRA_AIC_LEVEL", "u8", ints(extract_array_body(h263, "intra_level_aic")), 16),
        fmt_1d("H263_INTRA_AIC_RUN", "u8", ints(extract_array_body(h263, "intra_run_aic")), 16),
        fmt_2d_pairs("H263_FORMAT", "u16", h263_fmt, 4),
        fmt_1d("AIC_DC_SCALE_TABLE", "u8", ints(extract_array_body(h263, "ff_aic_dc_scale_table")), 16),
        "pub const MODIFIED_QUANT_TAB: [2][32]u8 = {\n  { " + ", ".join(str(v) for v in mq_rows[0]) + " },\n  { " + ", ".join(str(v) for v in mq_rows[1]) + " },\n}",
        fmt_1d("H263_CHROMA_QSCALE_TABLE", "u8", ints(extract_array_body(h263, "ff_h263_chroma_qscale_table")), 16),
        fmt_1d("H263_MBA_MAX", "u16", ints(extract_array_body(h263, "ff_mba_max")), 6),
        fmt_1d("H263_MBA_LENGTH", "u8", ints(extract_array_body(h263, "ff_mba_length")), 7),
        fmt_2d_pairs("H263_PIXEL_ASPECT", "i32", pairs(extract_array_body(h263, "ff_h263_pixel_aspect")), 8),
        fmt_1d("H263_LOOP_FILTER_STRENGTH", "u8", ints(extract_array_body(h263dsp, "ff_h263_loop_filter_strength")), 16),
        fmt_1d("H263_WRONG_RUN", "u8", ints(extract_array_body(h263enc, "wrong_run")), 16),
    ]
    out_path = "packages/codecs/h263_h261/src/data_tables.silk"
    with open(out_path, "w", encoding="utf-8") as f:
        f.write("\n\n".join(parts) + "\n")
    print(f"Wrote {out_path}")

if __name__ == "__main__":
    main()
