#!/usr/bin/env python3
"""Generate packages/codecs/twinvq_metasound/src/{tvq_tables,ms_tables}.silk verbatim from FFmpeg 9.1."""
import re
import sys
from pathlib import Path

SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache/silk-ffmpeg/ffmpeg-9.1"
OUT_DIR = Path("packages/codecs/twinvq_metasound/src")


def strip_comments(s: str) -> str:
    s = re.sub(r"/\*.*?\*/", "", s, flags=re.S)
    s = re.sub(r"//.*", "", s)
    return s


def parse_ints(body: str) -> list[int]:
    return [int(t, 0) for t in re.findall(r"-?(?:0x[0-9a-fA-F]+|\d+)", body)]


def parse_floats(body: str) -> list[float]:
    return [float(t.rstrip("fF")) for t in re.findall(r"-?(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?[fF]?", body)]


def fmt_1d(name: str, ty: str, vals: list, cols: int = 16, is_f: bool = False) -> str:
    lines = [f"pub const {name}: [{len(vals)}]{ty} = {{"]
    for i in range(0, len(vals), cols):
        row = [f"{repr(float(v))}f32" if is_f else str(v) for v in vals[i : i + cols]]
        lines.append("  " + ", ".join(row) + ",")
    lines.append("}")
    return "\n".join(lines)


def fmt_pool(prefix: str, ty: str, arrays: list[tuple[str, list]], is_f: bool = False) -> tuple[str, dict[str, tuple[int, int]]]:
    pool: list = []
    meta: dict[str, tuple[int, int]] = {}
    for nm, vals in arrays:
        meta[nm] = (len(pool), len(vals))
        pool.extend(vals)
    cols = 10 if is_f else 20
    return fmt_1d(f"{prefix}_POOL", ty, pool, cols, is_f), meta


def parse_simple_arrays(text: str, ctype: str, is_f: bool = False) -> list[tuple[str, list]]:
    pat = re.compile(rf"(?:static\s+)?const\s+{re.escape(ctype)}\s+(\w+)\s*(?:\[[^\]]*\])+\s*=\s*\{{(.*?)\}}\s*;", re.S)
    out = []
    for m in pat.finditer(text):
        vals = parse_floats(m.group(2)) if is_f else parse_ints(m.group(2))
        out.append((m.group(1), vals))
    return out


def parse_twinvq_struct_tab(text: str) -> tuple[list[tuple[str, list]], list[tuple[str, list]]]:
    # Parse struct field names/types/sizes in `static const struct twinvq_data { ... }`
    ms = re.search(r"static const struct twinvq_data\s*\{(.*?)\}\s*tab\s*=\s*\{(.*?)\n\}\s*;", text, re.S)
    assert ms, "missing struct twinvq_data tab"
    fields_txt, init_txt = ms.group(1), ms.group(2)
    fields = []
    for m in re.finditer(r"(int16_t|float)\s+(\w+)\[(\d+)\]\s*;", fields_txt):
        fields.append((m.group(1), m.group(2), int(m.group(3))))
    # Parse C99 designated initializers `.field = { ... }` (or positional fallback)
    fmap = {nm: (cty, cnt) for cty, nm, cnt in fields}
    named = {}
    i = 0
    n = len(init_txt)
    while i < n:
        md = re.search(r"\.(\w+)\s*=\s*\{", init_txt[i:])
        if not md:
            break
        fn = md.group(1)
        pos = i + md.end()
        depth = 1
        start = pos
        while pos < n and depth > 0:
            if init_txt[pos] == "{":
                depth += 1
            elif init_txt[pos] == "}":
                depth -= 1
            pos += 1
        named[fn] = init_txt[start : pos - 1]
        i = pos
    assert len(named) == len(fields), f"named {len(named)} != fields {len(fields)}"
    i16_arrs, f32_arrs = [], []
    for cty, nm, cnt in fields:
        blk = named[nm]
        if cty == "float":
            vals = parse_floats(blk)
            assert len(vals) == cnt, f"{nm}: {len(vals)} != {cnt}"
            f32_arrs.append((nm, vals))
        else:
            vals = parse_ints(blk)
            assert len(vals) == cnt, f"{nm}: {len(vals)} != {cnt}"
            i16_arrs.append((nm, vals))
    return i16_arrs, f32_arrs


def parse_mode_tabs(text: str) -> list[tuple[str, list[dict], tuple]]:
    pat = re.compile(r"static const TwinVQModeTab\s+(\w+)\s*=\s*\{(.*?)\n\}\s*;", re.S)
    modes = []
    for m in pat.finditer(text):
        name, body = m.group(1), m.group(2)
        fms = []
        fm_block = re.search(r"\{\s*(\{.*?\})\s*\}\s*,(.*)$", body, re.S)
        assert fm_block, f"bad mode {name}"
        for fm in re.finditer(r"\{([^{}]+)\}", fm_block.group(1)):
            parts = [p.strip().replace("tab.", "") for p in fm.group(1).split(",")]
            assert len(parts) == 9, f"{name} fm={parts}"
            fms.append({
                "sub": int(parts[0]), "bark_tab": parts[1], "bark_env_size": int(parts[2]),
                "bark_cb": parts[3], "bark_n_coef": int(parts[4]), "bark_n_bit": int(parts[5]),
                "cb0": parts[6], "cb1": parts[7], "cb_len_read": int(parts[8]),
            })
        assert len(fms) == 3, f"{name} len(fms)={len(fms)}"
        rest = [p.strip().replace("tab.", "") for p in fm_block.group(2).split(",") if p.strip()]
        assert len(rest) == 13, f"{name} rest={rest}"
        modes.append((name, fms, tuple(rest)))
    return modes


def fmt_mode(nm, fms, rest, u16_m, i16_m, f32_m, prefix: str) -> str:
    def rng(m, key):
        off, ln = m[key]
        return f"{off}, {ln}"
    fm_lines = []
    for fm in fms:
        fm_lines.append(
            f"    {{ {fm['sub']}, {rng(u16_m, fm['bark_tab'])}, {fm['bark_env_size']}, "
            f"{rng(i16_m, fm['bark_cb'])}, {fm['bark_n_coef']}, {fm['bark_n_bit']}, "
            f"{rng(i16_m, fm['cb0'])}, {rng(i16_m, fm['cb1'])}, {fm['cb_len_read']} }},"
        )
    sz, nlsp, lsp_nm, lb0, lb1, lb2, lspl, ppc_cb, ppb, psb, psl, pgb, p2w = rest
    return (
        f"pub const {prefix}_{nm.upper()}: ModeSpec = {{\n"
        f"  .fmode = {{\n" + "\n".join(fm_lines) + "\n  },\n"
        f"  .size = {sz}, .nLsp = {nlsp}, .lspOff = {f32_m[lsp_nm][0]}, .lspLen = {f32_m[lsp_nm][1]},\n"
        f"  .lspBit0 = {lb0}, .lspBit1 = {lb1}, .lspBit2 = {lb2}, .lspSplit = {lspl},\n"
        f"  .ppcCbOff = {i16_m[ppc_cb][0]}, .ppcCbLen = {i16_m[ppc_cb][1]},\n"
        f"  .ppcPeriodBit = {ppb}, .ppcShapeBit = {psb}, .ppcShapeLen = {psl},\n"
        f"  .pgainBit = {pgb}, .peakPer2Wid = {p2w},\n"
        f"}}"
    )


def main():
    lc = SRC / "libavcodec"
    sh_raw = (lc / "metasound_twinvq_data.h").read_text()
    td_raw = (lc / "twinvq_data.h").read_text()
    tdec_raw = (lc / "twinvqdec.c").read_text()
    md_raw = (lc / "metasound_data.h").read_text()

    n_sh = re.search(r"/\*.*?\*/", sh_raw, re.S).group(0)
    n_td = re.search(r"/\*.*?\*/", td_raw, re.S).group(0)
    n_md = re.search(r"/\*.*?\*/", md_raw, re.S).group(0)

    sh_c = strip_comments(sh_raw)
    td_c = strip_comments(td_raw)
    tdec_c = strip_comments(tdec_raw)
    md_c = strip_comments(md_raw)

    # Shared LSP arrays (metasound_twinvq_data.h)
    sh_lsp = parse_simple_arrays(sh_c, "float", True)
    assert len(sh_lsp) == 5, [x[0] for x in sh_lsp]

    # TwinVQ tables
    tvq_u16 = parse_simple_arrays(td_c, "uint16_t", False)
    tvq_i16, tvq_f32_extra = parse_twinvq_struct_tab(td_c)
    tvq_u8 = parse_simple_arrays(td_c, "uint8_t", False)
    assert len(tvq_u8) == 6, [x[0] for x in tvq_u8]  # tab7..tab12
    tvq_u8_map = {}
    tvq_u8_pool = []
    for nm, vals in tvq_u8:
        tvq_u8_map[nm] = (len(tvq_u8_pool), len(vals))
        tvq_u8_pool.extend(vals)
    # Build tabs[13] table directly from twinvq_data.h
    tabs_m = re.search(r"tabs\[\]\s*=\s*\{(.*?)\}\s*;", td_c, re.S)
    assert tabs_m
    tabs_entries = []
    for tm in re.finditer(r"\{\s*(\d+)\s*,\s*(NULL|&(\w+)\[0\]\[0\])\s*\}", tabs_m.group(1)):
        sz = int(tm.group(1))
        if tm.group(3) is None:
            tabs_entries.append((sz, 0))
        else:
            tabs_entries.append((sz, tvq_u8_map[tm.group(3)][0]))
    assert len(tabs_entries) == 13

    tvq_u16_s, tvq_u16_m = fmt_pool("TVQ_BARK", "u16", tvq_u16)
    tvq_i16_s, tvq_i16_m = fmt_pool("TVQ_I16", "i16", tvq_i16)
    tvq_f32_s, tvq_f32_m = fmt_pool("TVQ_LSP", "f32", sh_lsp + tvq_f32_extra, True)
    tvq_u8_s = fmt_1d("TVQ_RND_POOL", "u8", tvq_u8_pool, 24)
    tvq_tabs_s = "pub const TVQ_RND_TABS: [13][2]u16 = {\n" + "\n".join(f"  {{ {a}, {b} }}," for a, b in tabs_entries) + "\n}"

    tvq_modes = parse_mode_tabs(tdec_c)
    assert len(tvq_modes) == 9
    tvq_modes_s = "\n\n".join(fmt_mode(nm, fms, rest, tvq_u16_m, tvq_i16_m, tvq_f32_m, "TVQ") for nm, fms, rest in tvq_modes)

    # Also write the shared struct definitions into tvq_tables.silk!
    structs_s = """pub struct FrameModeSpec {
  pub sub: u8,
  pub barkTabOff: u16,
  pub barkTabLen: u16,
  pub barkEnvSize: u8,
  pub barkCbOff: u32,
  pub barkCbLen: u32,
  pub barkNCoef: u8,
  pub barkNBit: u8,
  pub cb0Off: u32,
  pub cb0Len: u32,
  pub cb1Off: u32,
  pub cb1Len: u32,
  pub cbLenRead: u8,
}

pub struct ModeSpec {
  pub fmode: [3]FrameModeSpec,
  pub size: u16,
  pub nLsp: u8,
  pub lspOff: u32,
  pub lspLen: u32,
  pub lspBit0: u8,
  pub lspBit1: u8,
  pub lspBit2: u8,
  pub lspSplit: u8,
  pub ppcCbOff: u32,
  pub ppcCbLen: u32,
  pub ppcPeriodBit: u8,
  pub ppcShapeBit: u8,
  pub ppcShapeLen: u8,
  pub pgainBit: u8,
  pub peakPer2Wid: u16,
}"""

    (OUT_DIR / "tvq_tables.silk").write_text(
        f"{n_sh}\n{n_td}\n\n"
        "// Generated by tools/tables/twinvq.py from FFmpeg 9.1 metasound_twinvq_data.h, twinvq_data.h, twinvqdec.c.\n\n"
        f"{structs_s}\n\n{tvq_u16_s}\n\n{tvq_i16_s}\n\n{tvq_f32_s}\n\n{tvq_u8_s}\n\n{tvq_tabs_s}\n\n{tvq_modes_s}\n"
    )

    # MetaSound tables (reuse TVQ_LSP_POOL for ff_metasound_lsp*!)
    ms_u16 = parse_simple_arrays(md_c, "uint16_t", False)
    ms_i16 = parse_simple_arrays(md_c, "int16_t", False)
    ms_u16_s, ms_u16_m = fmt_pool("MS_BARK", "u16", ms_u16)
    for dm in re.finditer(r"#define\s+(bark_tab_\w+)\s+(bark_tab_\w+)", md_c):
        ms_u16_m[dm.group(1)] = ms_u16_m[dm.group(2)]
    ms_i16_s, ms_i16_m = fmt_pool("MS_I16", "i16", ms_i16)
    ms_modes = parse_mode_tabs(md_c)
    assert len(ms_modes) == 13
    ms_modes_s = "\n\n".join(fmt_mode(nm, fms, rest, ms_u16_m, ms_i16_m, tvq_f32_m, "MS") for nm, fms, rest in ms_modes)

    (OUT_DIR / "ms_tables.silk").write_text(
        f"{n_md}\n\n"
        "// Generated by tools/tables/twinvq.py from FFmpeg 9.1 metasound_data.h.\n"
        "import tvq_tables { ModeSpec }\n\n"
        f"{ms_u16_s}\n\n{ms_i16_s}\n\n{ms_modes_s}\n"
    )
    print(
        f"GENERATED tvq_tables.silk (u16={len(tvq_u16)}, i16={len(tvq_i16)}, f32={len(sh_lsp)+len(tvq_f32_extra)}, modes={len(tvq_modes)}) "
        f"& ms_tables.silk (u16={len(ms_u16)}, i16={len(ms_i16)}, modes={len(ms_modes)})"
    )


if __name__ == "__main__":
    main()
