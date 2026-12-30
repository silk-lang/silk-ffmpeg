#!/usr/bin/env python3
"""Generate packages/codecs/speech_speex_evrc_qcelp/src/tables.silk verbatim from FFmpeg 9.1 sources."""
import re
import sys
from pathlib import Path

SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache/silk-ffmpeg/ffmpeg-9.1"
OUT = Path("packages/codecs/speech_speex_evrc_qcelp/src/tables.silk")


def strip_comments(s: str) -> str:
    s = re.sub(r"/\*.*?\*/", "", s, flags=re.S)
    s = re.sub(r"//.*", "", s)
    return s


def extract_body(text: str, name: str) -> str:
    m = re.search(rf"\b{re.escape(name)}\s*(?:\[[^\]]*\])*\s*=\s*\{{(.*?)\}}\s*;", text, flags=re.S)
    assert m, f"missing {name}"
    return m.group(1)


def parse_nums(body: str, is_f: bool = False):
    if is_f:
        toks = re.findall(r"-?(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?[fF]?", body)
        return [float(t.rstrip("fF")) for t in toks]
    return [int(t, 0) for t in re.findall(r"-?(?:0x[0-9a-fA-F]+|\d+)", body)]


def parse_2d(body: str, is_f: bool = False):
    return [parse_nums(m.group(1), is_f) for m in re.finditer(r"\{([^{}]+)\}", body)]


def fmt_f(v: float, is_f64: bool) -> str:
    s = repr(float(v))
    return s if is_f64 else f"{s}f32"


def fmt_1d(name: str, ty: str, vals, cols: int = 12, is_f: bool = False) -> str:
    f64 = ty == "f64"
    lines = [f"pub const {name}: [{len(vals)}]{ty} = {{"]
    for i in range(0, len(vals), cols):
        row = [fmt_f(v, f64) if is_f else str(v) for v in vals[i : i + cols]]
        lines.append("  " + ", ".join(row) + ",")
    lines.append("}")
    return "\n".join(lines)


def fmt_2d(name: str, ty: str, rows: list[list], is_f: bool = False) -> str:
    f64 = ty == "f64"
    c = len(rows[0])
    lines = [f"pub const {name}: [{len(rows)}][{c}]{ty} = {{"]
    for r in rows:
        row = [fmt_f(v, f64) if is_f else str(v) for v in r]
        lines.append("  { " + ", ".join(row) + " },")
    lines.append("}")
    return "\n".join(lines)


def parse_qcelp_bitmap(body: str, offsets: dict[str, int]):
    rows = []
    for m in re.finditer(r"QCELP_OF\s*\(\s*(\w+)(?:\s*\[\s*(\d+)\s*\])?\s*,\s*(\d+)\s*,\s*(\d+)\s*\)", body):
        base, idx, pos, ln = m.group(1), m.group(2), int(m.group(3)), int(m.group(4))
        off = offsets[base] + (int(idx) if idx is not None else 0)
        rows.append([off, pos, ln])
    return rows


def main():
    qh = (SRC / "libavcodec/qcelpdata.h").read_text()
    eh = (SRC / "libavcodec/evrcdata.h").read_text()
    sh = (SRC / "libavcodec/speexdata.h").read_text()

    n1 = re.search(r"/\*.*?\*/", qh, flags=re.S).group(0)
    n2 = re.search(r"/\*.*?\*/", eh, flags=re.S).group(0)
    n3 = re.search(r"/\*.*?\*/", sh, flags=re.S).group(0)

    cq = strip_comments(qh)
    ce = strip_comments(eh)
    cs = strip_comments(sh)

    parts = []

    # --- QCELP ---
    # Exact byte offsets of QCELPFrame (all uint8_t fields in order, qcelpdec.c:45-62)
    qoffsets = {
        "cbsign": 0,       # [16]
        "cbgain": 16,      # [16]
        "cindex": 32,      # [16]
        "plag": 48,        # [4]
        "pfrac": 52,       # [4]
        "pgain": 56,       # [4]
        "lspv": 60,        # [10]
        "reserved": 70,    # 1
    }
    # Verify QCELPFrame field order directly from qcelpdec.c!
    mf = re.search(r"typedef struct QCELPFrame\s*\{(.*?)\}\s*QCELPFrame;", cq, flags=re.S)
    assert mf
    cur = 0
    derived = {}
    for ln in mf.group(1).splitlines():
        ln = ln.strip()
        if not ln:
            continue
        mm = re.match(r"uint8_t\s+(\w+)(?:\[(\d+)\])?\s*;", ln)
        assert mm, f"unexpected QCELPFrame field: {ln}"
        nm, cnt = mm.group(1), int(mm.group(2) or 1)
        derived[nm] = cur
        cur += cnt
    qoffsets = derived

    parts.append(fmt_1d("QCELP_HAMMSINC_TABLE", "f32", parse_nums(extract_body(cq, "qcelp_hammsinc_table"), True), 4, True))
    g12_raw = extract_body(cq, "qcelp_g12ga").replace("QCELP_SCALE", "8192.0")
    g12_vals = [float(eval(expr.strip(), {"__builtins__": {}}, {})) for expr in g12_raw.split(",") if expr.strip()]
    assert len(g12_vals) == 61, len(g12_vals)
    parts.append(fmt_1d("QCELP_G12GA", "f32", g12_vals, 8, True))
    parts.append(fmt_1d("QCELP_RATE_FULL_CODEBOOK", "i16", parse_nums(extract_body(cq, "qcelp_rate_full_codebook")), 12))
    parts.append(fmt_1d("QCELP_RATE_HALF_CODEBOOK", "i8", parse_nums(extract_body(cq, "qcelp_rate_half_codebook")), 16))
    parts.append(fmt_1d("QCELP_RND_FIR_COEFS", "f64", parse_nums(extract_body(cq, "qcelp_rnd_fir_coefs"), True), 4, True))
    for k in range(1, 6):
        parts.append(fmt_2d(f"QCELP_LSPVQ{k}", "i16", parse_2d(extract_body(cq, f"qcelp_lspvq{k}"))))
    for rname in ("full", "half", "quarter", "octave"):
        btxt = extract_body(cq, f"qcelp_rate_{rname}_bitmap")
        bm = parse_qcelp_bitmap(btxt, qoffsets)
        assert len(bm) == btxt.count("QCELP_OF"), f"{rname}: {len(bm)} != {btxt.count('QCELP_OF')}"
        print(f"  QCELP_BITMAP_{rname.upper()}: {len(bm)} entries")
        parts.append(fmt_2d(f"QCELP_BITMAP_{rname.upper()}", "u8", bm))
    parts.append(f"pub const QCELP_FRAME_SIZE: usize = {cur}")

    # --- EVRC ---
    parts.append(fmt_2d("EVRC_ENERGY_QUANT", "f32", parse_2d(extract_body(ce, "evrc_energy_quant"), True), True))
    for nm in (
        "evrc_lspq_full_codebook1", "evrc_lspq_full_codebook2",
        "evrc_lspq_full_codebook3", "evrc_lspq_full_codebook4",
        "evrc_lspq_half_codebook1", "evrc_lspq_half_codebook2", "evrc_lspq_half_codebook3",
        "evrc_lspq_quant_codebook1", "evrc_lspq_quant_codebook2",
    ):
        parts.append(fmt_2d(nm.upper(), "f32", parse_2d(extract_body(ce, nm), True), True))
    parts.append(fmt_1d("EVRC_PITCH_GAIN_VQ", "f32", parse_nums(extract_body(ce, "pitch_gain_vq"), True), 8, True))
    parts.append(fmt_1d("EVRC_ESTIMATION_DELAY", "f32", parse_nums(extract_body(ce, "estimation_delay"), True), 5, True))
    parts.append(fmt_1d("EVRC_SUBFRAME_SIZES", "u8", parse_nums(extract_body(ce, "subframe_sizes")), 3))

    # --- SPEEX ---
    for nm in (
        "high_lsp_cdbk", "high_lsp_cdbk2",
        "exc_5_256_table", "exc_5_64_table", "gain_cdbk_nb",
        "exc_8_128_table", "exc_10_32_table", "exc_10_16_table",
        "gain_cdbk_lbr", "exc_20_32_table",
        "cdbk_nb", "cdbk_nb_low1", "cdbk_nb_low2", "cdbk_nb_high1", "cdbk_nb_high2",
        "hexc_table", "hexc_10_32_table",
    ):
        parts.append(fmt_1d(f"SPEEX_{nm.upper()}", "i8", parse_nums(extract_body(cs, nm)), 16))
    parts.append(fmt_2d("SPEEX_SHIFT_FILT", "f32", parse_2d(extract_body(cs, "shift_filt"), True), True))
    parts.append(fmt_1d("SPEEX_H0", "f32", parse_nums(extract_body(cs, "h0"), True), 8, True))
    parts.append(fmt_1d("SPEEX_GC_QUANT_BOUND", "f32", parse_nums(extract_body(cs, "gc_quant_bound"), True), 8, True))
    parts.append(fmt_1d("SPEEX_WB_SKIP_TABLE", "u16", parse_nums(extract_body(cs, "wb_skip_table")), 8))
    parts.append(fmt_1d("SPEEX_E_RATIO_QUANT", "f32", parse_nums(extract_body(cs, "e_ratio_quant"), True), 4, True))
    parts.append(fmt_1d("SPEEX_ATTENUATION", "f32", parse_nums(extract_body(cs, "attenuation"), True), 5, True))
    parts.append(fmt_1d("SPEEX_EXC_GAIN_QUANT_SCAL3_BOUND", "f32", parse_nums(extract_body(cs, "exc_gain_quant_scal3_bound"), True), 7, True))
    parts.append(fmt_1d("SPEEX_EXC_GAIN_QUANT_SCAL3", "f32", parse_nums(extract_body(cs, "exc_gain_quant_scal3"), True), 8, True))
    parts.append(fmt_1d("SPEEX_EXC_GAIN_QUANT_SCAL1_BOUND", "f32", parse_nums(extract_body(cs, "exc_gain_quant_scal1_bound"), True), 1, True))
    parts.append(fmt_1d("SPEEX_EXC_GAIN_QUANT_SCAL1", "f32", parse_nums(extract_body(cs, "exc_gain_quant_scal1"), True), 2, True))

    OUT.write_text(
        f"{n1}\n{n2}\n{n3}\n\n"
        "// Generated by tools/tables/speech.py from FFmpeg 9.1 qcelpdata.h, evrcdata.h, speexdata.h.\n\n"
        + "\n\n".join(parts)
        + "\n"
    )
    print(f"GENERATED {OUT} ({len(parts)} tables, QCELP_FRAME_SIZE={cur})")


if __name__ == "__main__":
    main()
