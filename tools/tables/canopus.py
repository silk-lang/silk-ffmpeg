#!/usr/bin/env python3
"""Generate packages/codecs/packed_canopus_speedhq/src/canopus_tables.silk from FFmpeg 9.1."""
import re
import sys
from pathlib import Path

FFMPEG = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache/silk-ffmpeg/ffmpeg-9.1"
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("packages/codecs/packed_canopus_speedhq/src/canopus_tables.silk")


def parse_array(text, name):
    m = re.search(rf"{re.escape(name)}(?:\[[^\]]*\])*\s*=\s*\{{(.*?)\}};", text, re.S)
    if not m:
        raise ValueError(f"Array {name} not found")
    body = re.sub(r"/\*.*?\*/", "", m.group(1), flags=re.S)
    body = re.sub(r"//.*", "", body)
    return body


def parse_ints(body):
    # Strip C designators like [PROFILE_1_OFFSET] =
    body = re.sub(r"\[[^\]]+\]\s*=", "", body)
    # Strip enum macros/expressions handled separately
    toks = re.findall(r"-?0x[0-9a-fA-F]+|-?\d+", body)
    return [int(t, 0) for t in toks]


def parse_hq_ac_sym(body):
    # Expressions like HQ_AC_INVALID_RUN (65) or (-1 << 7) | 1 or S(lvl, run)
    vals = []
    # Check if uses macro S( or RUN_LEVEL
    for line in body.splitlines():
        line = line.strip()
        if not line:
            continue
        for tok in line.split(","):
            tok = tok.strip()
            if not tok:
                continue
            if "HQ_AC_INVALID_RUN" in tok:
                vals.append(65)
            elif tok.startswith("S(") or tok.startswith("RL("):
                inner = tok[tok.index("(") + 1 : tok.rindex(")")].split(",")
                lvl = int(inner[0].strip(), 0)
                run = int(inner[1].strip(), 0)
                vals.append((lvl << 7) | (run & 0x7F))
            elif tok.startswith("(") and "<<" in tok:
                expr = tok.replace("<<", "<<")
                vals.append(eval(expr, {"__builtins__": {}}, {}))
            else:
                vals.append(int(tok, 0))
    return vals


def emit_i32_2d(lines, name, rows):
    cols = len(rows[0])
    lines.append(f"pub const {name}: [{len(rows)}][{cols}]i32 = {{")
    for r in rows:
        lines.append("  { " + ", ".join(str(x) for x in r) + " },")
    lines.append("}")


def emit_u8(lines, name, vals, per=16):
    lines.append(f"pub const {name}: [{len(vals)}]u8 = {{")
    for i in range(0, len(vals), per):
        lines.append("  " + ", ".join(str(v) for v in vals[i : i + per]) + ",")
    lines.append("}")


def emit_u16(lines, name, vals, per=12):
    lines.append(f"pub const {name}: [{len(vals)}]u16 = {{")
    for i in range(0, len(vals), per):
        lines.append("  " + ", ".join(f"0x{v:x}" for v in vals[i : i + per]) + ",")
    lines.append("}")


def emit_i16(lines, name, vals, per=12):
    lines.append(f"pub const {name}: [{len(vals)}]i16 = {{")
    for i in range(0, len(vals), per):
        lines.append("  " + ", ".join(str(v) for v in vals[i : i + per]) + ",")
    lines.append("}")


def main():
    hq_h = (FFMPEG / "libavcodec/hq_hqadata.h").read_text()
    hqx_h = (FFMPEG / "libavcodec/hqxvlc.h").read_text()
    shq_c = (FFMPEG / "libavcodec/speedhq.c").read_text()

    # qmats: evaluate enum QMATxx -> indices, parse 78 x 64
    qmat_body = parse_array(hq_h, "static const int32_t qmats")
    qmat_flat = parse_ints(qmat_body)
    assert len(qmat_flat) % 64 == 0, len(qmat_flat)
    n_qmats = len(qmat_flat) // 64
    qmats = [qmat_flat[i * 64 : (i + 1) * 64] for i in range(n_qmats)]

    # hq_quant_map: map QMATxx enum names to integer indices
    qenum_m = re.search(r"enum\s*\{(.*?)NUM_QMATS", hq_h, re.S)
    qenum_names = [t.strip().rstrip(",") for t in re.findall(r"QMAT[0-9A-F]{2}", qenum_m.group(1))]
    qmap_idx = {name: i for i, name in enumerate(qenum_names)}
    qmap_body = parse_array(hq_h, "static const uint8_t hq_quant_map")
    qmap_tokens = re.findall(r"QMAT[0-9A-F]{2}", qmap_body)
    assert len(qmap_tokens) == 16 * 2 * 4, len(qmap_tokens)
    qmap_vals = [qmap_idx[t] for t in qmap_tokens]

    # hq_ac_sym & hq_ac_lens (747 entries)
    ac_sym_body = parse_array(hq_h, "static const int16_t hq_ac_sym")
    # Extract macro definitions in hq_hqadata.h
    mac_env = {"HQ_AC_INVALID_RUN": 65}
    for mm in re.finditer(r"#define\s+(HQ_AC_\w+)\s+([^\n]+)", hq_h):
        try:
            mac_env[mm.group(1)] = eval(mm.group(2).strip(), {"__builtins__": {}}, mac_env)
        except Exception:
            pass
    ac_sym = []
    # Parse via token evaluation
    ac_sym_body_clean = ac_sym_body.replace("INVALID_ENT", "65").replace("HQ_AC_INVALID_RUN", "65")
    for tok in re.findall(r"E\(\s*-?\d+\s*,\s*-?\d+\s*\)|-?\d+", ac_sym_body_clean):
        if tok.startswith("E("):
            nums = re.findall(r"-?\d+", tok)
            lvl, run = int(nums[0]), int(nums[1])
            ac_sym.append((lvl * 128) | (run + 1))
        else:
            ac_sym.append(int(tok))
    ac_lens_body = parse_array(hq_h, "static const uint8_t hq_ac_lens").replace("INV", "16")
    ac_lens = parse_ints(ac_lens_body)
    assert len(ac_sym) == 747 and len(ac_lens) == 747, (len(ac_sym), len(ac_lens))

    # HQPROFILES
    prof_m = re.search(r"#define HQPROFILES\(.*?\n(.*?)(?=\n\n)", hq_h, re.S)
    prof_rows = []
    for line in prof_m.group(1).splitlines():
        mm = re.search(r"(DEF|M)\(\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+)\s*\)", line)
        if mm:
            kind, pnum, w, h, ns, tw, th = mm.groups()
            prof_rows.append((kind, int(pnum), int(w), int(h), int(ns), int(tw), int(th)))
    offsets = {}
    cur = 0
    for kind, pnum, w, h, ns, tw, th in prof_rows:
        if kind == "M":
            offsets[pnum] = cur
            cur += tw * th * 2
    profiles = [(offsets[pnum], w, h, ns, tw, th) for _, pnum, w, h, ns, tw, th in prof_rows]
    assert len(profiles) == 22, len(profiles)

    hq_perms = parse_ints(parse_array(hq_h, "static const uint8_t hq_perms"))
    assert len(hq_perms) == cur, (len(hq_perms), cur)

    # HQX tables
    dc9_bits = parse_ints(parse_array(hqx_h, "static const uint16_t dc9_vlc_bits"))
    dc9_lens = parse_ints(parse_array(hqx_h, "static const uint8_t dc9_vlc_lens"))
    dc10_bits = parse_ints(parse_array(hqx_h, "static const uint16_t dc10_vlc_bits"))
    dc10_lens = parse_ints(parse_array(hqx_h, "static const uint8_t dc10_vlc_lens"))
    dc11_bits = parse_ints(parse_array(hqx_h, "static const uint16_t dc11_vlc_bits"))
    dc11_lens = parse_ints(parse_array(hqx_h, "static const uint8_t dc11_vlc_lens"))

    hqx_rl_body = parse_array(hqx_h, "static const int16_t hqx_ac_run_level")
    hqx_rl = []
    for tok in re.findall(r"E\(\s*-?\d+\s*,\s*-?\d+\s*\)|-?\d+", hqx_rl_body):
        if tok.startswith("E("):
            nums = re.findall(r"-?\d+", tok)
            lvl, run = int(nums[0]), int(nums[1])
            hqx_rl.append((lvl * 128) | (run + 1))
        else:
            hqx_rl.append(int(tok))
    hqx_ac_lens = parse_ints(parse_array(hqx_h, "static const uint8_t hqx_ac_lens"))
    hqx_ac_nb = parse_ints(parse_array(hqx_h, "static const uint16_t hqx_ac_nb_elems"))
    assert len(hqx_rl) == sum(hqx_ac_nb) and len(hqx_ac_lens) == sum(hqx_ac_nb), (len(hqx_rl), len(hqx_ac_lens), sum(hqx_ac_nb))

    # Check hqx_ac lut bits in hqxvlc.h
    bits_m = re.search(r"hqx_ac\[NUM_HQX_AC\]\s*=\s*\{(.*?)\};", hqx_h, re.S)
    hqx_ac_bits = [int(x) for x in re.findall(r"\{\s*(\d+)\s*\}", bits_m.group(1))]
    assert len(hqx_ac_bits) == 6, hqx_ac_bits

    # SpeedHQ tables
    shq_vlc_vals = parse_ints(parse_array(shq_c, "const uint16_t ff_speedhq_vlc_table"))
    assert len(shq_vlc_vals) == 123 * 2
    shq_level = parse_ints(parse_array(shq_c, "const uint8_t ff_speedhq_level"))
    shq_run = parse_ints(parse_array(shq_c, "const uint8_t ff_speedhq_run"))
    assert len(shq_level) == 121 and len(shq_run) == 121

    lines = [
        "/*",
        " * Canopus HQ/HQA, HQX, and NewTek SpeedHQ tables",
        " * Copyright 2017 Steinar H. Gunderson",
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
        "// Generated by tools/tables/canopus.py from FFmpeg 9.1.",
        "pub struct HqProfile { pub tabOffset: usize, pub width: u32, pub height: u32, pub numSlices: usize, pub tabW: usize, pub tabH: usize }",
        "",
    ]
    emit_i32_2d(lines, "HQ_QMATS", qmats)
    emit_u8(lines, "HQ_QUANT_MAP", qmap_vals, 16)
    emit_i16(lines, "HQ_AC_SYM", ac_sym, 12)
    emit_u8(lines, "HQ_AC_LENS", ac_lens, 16)
    lines.append(f"pub const HQ_PROFILES: [{len(profiles)}]HqProfile = {{")
    for off, w, h, ns, tw, th in profiles:
        lines.append(f"  {{ {off}, {w}, {h}, {ns}, {tw}, {th} }},")
    lines.append("}")
    emit_u8(lines, "HQ_PERMS", hq_perms, 16)
    emit_u16(lines, "HQX_DC9_BITS", dc9_bits, 12)
    emit_u8(lines, "HQX_DC9_LENS", dc9_lens, 16)
    emit_u16(lines, "HQX_DC10_BITS", dc10_bits, 12)
    emit_u8(lines, "HQX_DC10_LENS", dc10_lens, 16)
    emit_u16(lines, "HQX_DC11_BITS", dc11_bits, 12)
    emit_u8(lines, "HQX_DC11_LENS", dc11_lens, 16)
    emit_i16(lines, "HQX_AC_SYM", hqx_rl, 12)
    emit_u8(lines, "HQX_AC_LENS", hqx_ac_lens, 16)
    lines.append(f"pub const HQX_AC_NB_ELEMS: [6]usize = {{ {', '.join(str(x) for x in hqx_ac_nb)} }}")
    lines.append(f"pub const HQX_AC_BITS: [6]u32 = {{ {', '.join(str(x) for x in hqx_ac_bits)} }}")
    lines.append("pub const SPEEDHQ_VLC_CODE: [123]u16 = {")
    codes = shq_vlc_vals[0::2]
    bits = shq_vlc_vals[1::2]
    for i in range(0, 123, 12):
        lines.append("  " + ", ".join(f"0x{v:04x}" for v in codes[i : i + 12]) + ",")
    lines.append("}")
    emit_u8(lines, "SPEEDHQ_VLC_BITS", bits, 16)
    emit_u8(lines, "SPEEDHQ_LEVEL", shq_level, 16)
    emit_u8(lines, "SPEEDHQ_RUN", shq_run, 16)
    lines.append("")
    OUT.write_text("\n".join(lines))
    print(f"Wrote {OUT}: {len(qmats)} qmats, {len(hq_perms)} perms, {len(hqx_rl)} hqx_ac")


if __name__ == "__main__":
    main()
