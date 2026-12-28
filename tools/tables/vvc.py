#!/usr/bin/env python3
"""vvc.py SOURCE OUT: writes the tables of packages/codecs/vvc/src. SOURCE is the FFmpeg source and OUT that directory."""

import re, subprocess, sys
from pathlib import Path

source, out = Path(sys.argv[1]), Path(sys.argv[2])
notice_tool = Path(__file__).resolve().parent.parent / "notice.py"


def strip_comments(t):
    return re.sub(r"/\*.*?\*/|//[^\n]*", "", t, flags=re.S)


def text(file):
    return strip_comments((source / file).read_text())


def brace_body(t, start):
    i = t.index("{", start)
    depth = 0
    for j in range(i, len(t)):
        c = t[j]
        if c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
            if depth == 0:
                return t[i : j + 1]
    raise ValueError("unbalanced braces")


def decl_body(file, name):
    t = text(file)
    m = re.search(r"\b" + re.escape(name) + r"\s*(\[[^=]*\]\s*)+=", t)
    if not m:
        raise ValueError(f"not found: {name} in {file}")
    return brace_body(t, m.end())


def ints(s, extra=None):
    if extra:
        for k, v in extra.items():
            s = re.sub(r"\b" + re.escape(k) + r"\b", str(v), s)
    return [int(n) for n in re.findall(r"-?\d+", s)]


def eval_enum(src_text, enum_name):
    m = re.search(r"\benum\s+" + re.escape(enum_name) + r"\s*\{", src_text)
    body = brace_body(src_text, m.start())[1:-1]
    env = {}
    cur = 0
    out_list = []
    for raw in body.split(","):
        line = raw.strip()
        if not line:
            continue
        if "=" in line:
            k, expr = line.split("=", 1)
            k = k.strip()
            val = eval(expr.strip(), {"__builtins__": {}}, env)
        else:
            k = line
            val = cur
        env[k] = val
        out_list.append((k, val))
        cur = val + 1
    return out_list, env


def expand_matrix_macro(t, macro_name, call_args):
    m = re.search(
        r"#define\s+" + re.escape(macro_name) + r"\s*\(([^)]+)\)\s*\\\n((?:[^\n]*\\\n)*[^\n]*)",
        t,
    )
    if not m:
        raise ValueError(f"macro not found: {macro_name}")
    params = [p.strip() for p in m.group(1).split(",")]
    body = m.group(2).replace("\\\n", "\n")
    mapping = dict(zip(params, call_args))
    def repl(tok):
        s = tok.group(0)
        return str(mapping[s]) if s in mapping else s
    expanded = re.sub(r"\b[A-Za-z_]\b", repl, body)
    expanded = re.sub(r"-\s*-", "", expanded)
    return ints(expanded)


def fmt_flat(nums, per_line=32):
    return "".join(
        "  " + ", ".join(map(str, nums[i : i + per_line])) + ",\n"
        for i in range(0, len(nums), per_line)
    )


def c1(name, kind, nums, doc="", per_line=32):
    head = f"/// {doc}\n" if doc else ""
    return f"{head}pub const {name}: [{len(nums)}]{kind} = {{\n{fmt_flat(nums, per_line)}}}\n"


def c2(name, kind, nums, d1, d2, doc="", per_line=32):
    assert len(nums) == d1 * d2, (name, len(nums), d1 * d2)
    head = f"/// {doc}\n" if doc else ""
    rows = []
    for i in range(d1):
        r = nums[i * d2 : (i + 1) * d2]
        if d2 <= per_line:
            rows.append("  { " + ", ".join(map(str, r)) + " },\n")
        else:
            rows.append("  {\n" + fmt_flat(r, per_line).replace("  ", "    ") + "  },\n")
    return f"{head}pub const {name}: [{d1}][{d2}]{kind} = {{\n{''.join(rows)}}}\n"


def c3(name, kind, nums, d1, d2, d3, doc="", per_line=32):
    assert len(nums) == d1 * d2 * d3, (name, len(nums), d1 * d2 * d3)
    head = f"/// {doc}\n" if doc else ""
    blocks = []
    for i in range(d1):
        sub = []
        for j in range(d2):
            off = (i * d2 + j) * d3
            r = nums[off : off + d3]
            if d3 <= per_line:
                sub.append("    { " + ", ".join(map(str, r)) + " },\n")
            else:
                sub.append("    {\n" + fmt_flat(r, per_line).replace("  ", "      ") + "    },\n")
        blocks.append("  {\n" + "".join(sub) + "  },\n")
    return f"{head}pub const {name}: [{d1}][{d2}][{d3}]{kind} = {{\n{''.join(blocks)}}}\n"


def c4(name, kind, nums, d1, d2, d3, d4, doc="", per_line=32):
    assert len(nums) == d1 * d2 * d3 * d4, (name, len(nums), d1 * d2 * d3 * d4)
    head = f"/// {doc}\n" if doc else ""
    b1 = []
    for i in range(d1):
        b2 = []
        for j in range(d2):
            b3 = []
            for k in range(d3):
                off = ((i * d2 + j) * d3 + k) * d4
                r = nums[off : off + d4]
                b3.append("      { " + ", ".join(map(str, r)) + " },\n")
            b2.append("    {\n" + "".join(b3) + "    },\n")
        b1.append("  {\n" + "".join(b2) + "  },\n")
    return f"{head}pub const {name}: [{d1}][{d2}][{d3}][{d4}]{kind} = {{\n{''.join(b1)}}}\n"


def write(name, files, parts):
    head = subprocess.run(
        [sys.executable, "-I", notice_tool, *(source / f for f in files)],
        capture_output=True,
        text=True,
        check=True,
    ).stdout.strip()
    port = (
        "// Port of the tables of "
        + ", ".join(files)
        + " (FFmpeg 9.1).\n// Generated by tools/tables/vvc.py. Do not edit.\n"
    )
    (out / name).write_text(head + "\n\n" + port + "".join(parts))


D = "libavcodec/vvc/data.c"
C = "libavcodec/vvc/cabac.c"

raw_d = (source / D).read_text()
# Expand DCT8 / DST7 matrix calls
def get_mat(var_name, macro_name, n):
    m = re.search(r"\b" + re.escape(var_name) + r"\s*\[\d+\]\[\d+\]\s*=\s*" + re.escape(macro_name) + r"\s*\(([^)]+)\)", raw_d)
    if not m:
        raise ValueError(f"missing {var_name}")
    args = [int(x.strip()) for x in m.group(1).split(",")]
    vals = expand_matrix_macro(raw_d, macro_name, args)
    assert len(vals) == n * n, (var_name, len(vals), n * n)
    return vals

def parse_braced(s):
    """Parse nested C { ... } initializer into nested Python lists of ints."""
    toks = re.findall(r"\{|\}|-?\d+", s)
    stack = []
    cur = None
    for tok in toks:
        if tok == "{":
            nxt = []
            if cur is not None:
                cur.append(nxt)
                stack.append(cur)
            cur = nxt
        elif tok == "}":
            if not stack:
                return cur
            cur = stack.pop()
        else:
            cur.append(int(tok))
    raise ValueError("unbalanced braces in initializer")


def flatten_padded(tree, dims):
    if len(dims) == 1:
        assert len(tree) <= dims[0], (len(tree), dims[0])
        return tree + [0] * (dims[0] - len(tree))
    out = []
    assert len(tree) <= dims[0], (len(tree), dims[0])
    for i in range(dims[0]):
        sub = tree[i] if i < len(tree) else []
        out.extend(flatten_padded(sub, dims[1:]))
    return out


data_parts = [
    c3("DIAG_SCAN_X", "u8", flatten_padded(parse_braced(decl_body(D, "ff_vvc_diag_scan_x")), (5, 5, 256)), 5, 5, 256, "`ff_vvc_diag_scan_x`."),
    c3("DIAG_SCAN_Y", "u8", flatten_padded(parse_braced(decl_body(D, "ff_vvc_diag_scan_y")), (5, 5, 256)), 5, 5, 256, "`ff_vvc_diag_scan_y`."),
    c1("SCALING_PRED_8", "u8", ints(decl_body(D, "ff_vvc_scaling_pred_8")), "`ff_vvc_scaling_pred_8`.", 16),
    c1("SCALING_PRED_16", "u8", ints(decl_body(D, "ff_vvc_scaling_pred_16")), "`ff_vvc_scaling_pred_16`.", 16),
    c1("SCALING_LIST0", "i32", ints(decl_body(D, "ff_vvc_scaling_list0")), "`ff_vvc_scaling_list0`.", 16),
    c3("MIP_MATRIX_4X4", "u8", flatten_padded(parse_braced(decl_body(D, "mip_matrix_4x4")), (16, 16, 4)), 16, 16, 4, "`mip_matrix_4x4`."),
    c3("MIP_MATRIX_8X8", "u8", flatten_padded(parse_braced(decl_body(D, "mip_matrix_8x8")), (8, 16, 8)), 8, 16, 8, "`mip_matrix_8x8`."),
    c3("MIP_MATRIX_16X16", "u8", flatten_padded(parse_braced(decl_body(D, "mip_matrix_16x16")), (6, 64, 7)), 6, 64, 7, "`mip_matrix_16x16`."),
    c2("DCT8_4X4", "i8", get_mat("ff_vvc_dct8_4x4", "DEFINE_DCT8_P4_MATRIX", 4), 4, 4, "`ff_vvc_dct8_4x4`."),
    c2("DCT8_8X8", "i8", get_mat("ff_vvc_dct8_8x8", "DEFINE_DCT8_P8_MATRIX", 8), 8, 8, "`ff_vvc_dct8_8x8`."),
    c2("DCT8_16X16", "i8", get_mat("ff_vvc_dct8_16x16", "DEFINE_DCT8_P16_MATRIX", 16), 16, 16, "`ff_vvc_dct8_16x16`."),
    c2("DCT8_32X32", "i8", get_mat("ff_vvc_dct8_32x32", "DEFINE_DCT8_P32_MATRIX", 32), 32, 32, "`ff_vvc_dct8_32x32`."),
    c2("DST7_4X4", "i8", get_mat("ff_vvc_dst7_4x4", "DEFINE_DST7_P4_MATRIX", 4), 4, 4, "`ff_vvc_dst7_4x4`."),
    c2("DST7_8X8", "i8", get_mat("ff_vvc_dst7_8x8", "DEFINE_DST7_P8_MATRIX", 8), 8, 8, "`ff_vvc_dst7_8x8`."),
    c2("DST7_16X16", "i8", get_mat("ff_vvc_dst7_16x16", "DEFINE_DST7_P16_MATRIX", 16), 16, 16, "`ff_vvc_dst7_16x16`."),
    c2("DST7_32X32", "i8", get_mat("ff_vvc_dst7_32x32", "DEFINE_DST7_P32_MATRIX", 32), 32, 32, "`ff_vvc_dst7_32x32`."),
    c4("LFNST_4X4", "i8", flatten_padded(parse_braced(decl_body(D, "ff_vvc_lfnst_4x4")), (4, 2, 16, 16)), 4, 2, 16, 16, "`ff_vvc_lfnst_4x4`."),
    c4("LFNST_8X8", "i8", flatten_padded(parse_braced(decl_body(D, "ff_vvc_lfnst_8x8")), (4, 2, 16, 48)), 4, 2, 16, 48, "`ff_vvc_lfnst_8x8`."),
    c1("LFNST_TR_SET_INDEX", "u8", ints(decl_body(D, "ff_vvc_lfnst_tr_set_index")), "`ff_vvc_lfnst_tr_set_index`."),
    c2("ALF_FIX_FILT_COEFF", "i16", flatten_padded(parse_braced(decl_body(D, "ff_vvc_alf_fix_filt_coeff")), (64, 12)), 64, 12, "`ff_vvc_alf_fix_filt_coeff`."),
    c2("ALF_CLASS_TO_FILT_MAP", "u8", flatten_padded(parse_braced(decl_body(D, "ff_vvc_alf_class_to_filt_map")), (16, 25)), 16, 25, "`ff_vvc_alf_class_to_filt_map`."),
    c1("ALF_APS_CLASS_TO_FILT_MAP", "u8", ints(decl_body(D, "ff_vvc_alf_aps_class_to_filt_map")), "`ff_vvc_alf_aps_class_to_filt_map`."),
    c3("INTER_LUMA_FILTERS", "i8", flatten_padded(parse_braced(decl_body(D, "ff_vvc_inter_luma_filters")), (7, 16, 8)), 7, 16, 8, "`ff_vvc_inter_luma_filters`."),
    c3("INTER_CHROMA_FILTERS", "i8", flatten_padded(parse_braced(decl_body(D, "ff_vvc_inter_chroma_filters")), (3, 32, 4)), 3, 32, 4, "`ff_vvc_inter_chroma_filters`."),
    c2("INTER_LUMA_DMVR_FILTERS", "i8", flatten_padded(parse_braced(decl_body(D, "ff_vvc_inter_luma_dmvr_filters")), (16, 2)), 16, 2, "`ff_vvc_inter_luma_dmvr_filters`."),
]

def expand_filter_g(s):
    return re.sub(
        r"FILTER_G\s*\(\s*(\d+)\s*\)",
        lambda m: "{ %d, %d, %d, %d }" % (
            16 - (int(m.group(1)) >> 1),
            32 - (int(m.group(1)) >> 1),
            16 + (int(m.group(1)) >> 1),
            int(m.group(1)) >> 1,
        ),
        s,
    )

data_parts.extend([
    c3("INTRA_LUMA_FILTER", "i8", flatten_padded(parse_braced(expand_filter_g(decl_body(D, "ff_vvc_intra_luma_filter"))), (2, 32, 4)), 2, 32, 4, "`ff_vvc_intra_luma_filter`."),
    c1("GPM_ANGLE_IDX", "u8", ints(decl_body(D, "ff_vvc_gpm_angle_idx")), "`ff_vvc_gpm_angle_idx`."),
    c1("GPM_DISTANCE_IDX", "u8", ints(decl_body(D, "ff_vvc_gpm_distance_idx")), "`ff_vvc_gpm_distance_idx`."),
    c1("GPM_DISTANCE_LUT", "i8", ints(decl_body(D, "ff_vvc_gpm_distance_lut")), "`ff_vvc_gpm_distance_lut`."),
    c1("GPM_ANGLE_TO_MIRROR", "u8", (ints(decl_body(D, "ff_vvc_gpm_angle_to_mirror")) + [0])[:32], "`ff_vvc_gpm_angle_to_mirror`."),
    c1("GPM_ANGLE_TO_WEIGHTS_IDX", "u8", ints(decl_body(D, "ff_vvc_gpm_angle_to_weights_idx").replace("INV", "255")), "`ff_vvc_gpm_angle_to_weights_idx`."),
    c3("GPM_WEIGHTS_OFFSET_X", "u8", flatten_padded(parse_braced(decl_body(D, "ff_vvc_gpm_weights_offset_x")), (64, 4, 4)), 64, 4, 4, "`ff_vvc_gpm_weights_offset_x`."),
    c3("GPM_WEIGHTS_OFFSET_Y", "u8", flatten_padded(parse_braced(decl_body(D, "ff_vvc_gpm_weights_offset_y")), (64, 4, 4)), 64, 4, 4, "`ff_vvc_gpm_weights_offset_y`."),
])
write("data_tables.silk", [D], data_parts)
write("gpm_weights.silk", [D], [c2("GPM_WEIGHTS", "u8", flatten_padded(parse_braced(decl_body(D, "ff_vvc_gpm_weights")), (6, 112 * 112)), 6, 112 * 112, "`ff_vvc_gpm_weights`.", 64)])

t_c = text(C)
elems, env = eval_enum(t_c, "SyntaxElement")
n_ctx = env["SYNTAX_ELEMENT_LAST"]
init = ints(decl_body(C, "init_values"), {"CNU": 35})
assert len(init) == 4 * n_ctx, (len(init), 4 * n_ctx)
offsets = [f"pub const CTX_{k}: usize = {v}\n" for k, v in elems if k != "SYNTAX_ELEMENT_LAST"]
offsets.append(f"pub const VVC_CONTEXTS: usize = {n_ctx}\n")
qstate = ints(decl_body(C, "qstate_translate_table"))
write(
    "cabac_tables.silk",
    [C],
    [
        "// `CTX_*`: offsets in `CABAC_INIT` for each `SyntaxElement`.\n",
        *offsets,
        c2("CABAC_INIT", "u8", init, 4, n_ctx, "`init_values`."),
        c2("QSTATE_TRANSLATE", "u8", qstate, 4, 2, "`qstate_translate_table`."),
    ],
)
print(f"Wrote data_tables.silk, gpm_weights.silk, cabac_tables.silk (VVC_CONTEXTS={n_ctx})")
