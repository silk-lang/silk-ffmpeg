#!/usr/bin/env python3
"""Generate packages/codecs/tiff/src/geotiff_data.silk from FFmpeg 9.1 libavcodec/tiff_data.h."""
import re
import sys
from pathlib import Path


def parse_define_pairs(text: str, macro_name: str):
    m = re.search(rf"#define\s+{macro_name}\([^)]*\)\s*(.*?)(?:\n\n|\n#define|\Z)", text, re.S)
    if not m:
        raise ValueError(f"missing macro {macro_name}")
    body = m.group(1)
    # Strip line continuations
    body = body.replace("\\\n", "\n")
    return re.findall(r"F\(\s*([A-Za-z0-9_]+)\s*,\s*([A-Za-z0-9_]+)\s*\)", body)


def parse_string_array(text: str, name: str):
    m = re.search(rf"static\s+const\s+char\s+\*const\s+{name}\[\]\s*=\s*\{{(.*?)\}};", text, re.S)
    if not m:
        raise ValueError(f"missing array {name}")
    body = re.sub(r"/\*.*?\*/", "", m.group(1), flags=re.S)
    items = []
    for line in body.split(","):
        s = line.strip()
        if not s:
            continue
        if s == "NULL":
            items.append("")
        else:
            sm = re.fullmatch(r'"((?:[^"\\]|\\.)*)"', s)
            if not sm:
                raise ValueError(f"unexpected item in {name}: {s!r}")
            items.append(sm.group(1))
    return items


def parse_kv_array(text: str, name: str):
    m = re.search(rf"static\s+const\s+TiffGeoTagKeyName\s+{name}\[\]\s*=\s*\{{(.*?)\}};", text, re.S)
    if not m:
        raise ValueError(f"missing kv array {name}")
    body = re.sub(r"/\*.*?\*/", "", m.group(1), flags=re.S)
    return [(int(k), v) for k, v in re.findall(r"\{\s*(\d+)\s*,\s*\"((?:[^\"\\]|\\.)*)\"\s*\}", body)]


def silk_str(s: str) -> str:
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'


def main():
    if len(sys.argv) != 3:
        sys.exit("usage: tiff_geo.py <ffmpeg-9.1-src> <out.silk>")
    src = Path(sys.argv[1]) / "libavcodec" / "tiff_data.h"
    text = src.read_text(encoding="utf-8")

    type_map = {"SHORT": 0, "DOUBLE": 34736, "STRING": 34737}
    groups = [
        ("CONF", 1024, "CONF_NAME_TYPE_MAP"),
        ("GEOG", 2048, "GEOG_NAME_TYPE_MAP"),
        ("PROJ", 3072, "PROJ_NAME_TYPE_MAP"),
        ("VERT", 4096, "VERT_NAME_TYPE_MAP"),
    ]
    lines = [
        "/*",
        " * TIFF GeoTIFF data tables",
        " * Copyright (c) 2011 Thomas Kuehnel",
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
        "// Generated from libavcodec/tiff_data.h (FFmpeg 9.1) by tools/tables/tiff_geo.py.",
        "//! GeoTIFF key name, type, and code lookup tables.",
        "",
        "pub struct GeoKeyEntry { pub name: &'static [u8], pub kind: i32 }",
        "pub struct GeoCodeEntry { pub key: u16, pub name: &'static [u8] }",
        "",
    ]

    for gname, offset, macro in groups:
        pairs = parse_define_pairs(text, macro)
        lines.append(f"const {gname}_KEY_OFFSET: i32 = {offset}")
        lines.append(f"const {gname}_KEYS: [{len(pairs)}]GeoKeyEntry = {{")
        for nm, tp in pairs:
            lines.append(f"  {{ .name = {silk_str(nm)}, .kind = {type_map[tp]} }},")
        lines.append("}")
        lines.append("")

    str_tables = [
        ("GT_MODEL_TYPE", 1, "tiff_gt_model_type_codes"),
        ("GT_RASTER_TYPE", 1, "tiff_gt_raster_type_codes"),
        ("LINEAR_UNIT", 9001, "tiff_linear_unit_codes"),
        ("ANGULAR_UNIT", 9101, "tiff_angular_unit_codes"),
        ("GCS_TYPE", 4201, "tiff_gcs_type_codes"),
        ("GCSE_TYPE", 4001, "tiff_gcse_type_codes"),
        ("GEODETIC_DATUM", 6201, "tiff_geodetic_datum_codes"),
        ("GEODETIC_DATUM_E", 6001, "tiff_geodetic_datum_e_codes"),
        ("ELLIPSOID", 7001, "tiff_ellipsoid_codes"),
        ("PRIME_MERIDIAN", 8901, "tiff_prime_meridian_codes"),
        ("COORD_TRANS", 1, "tiff_coord_trans_codes"),
        ("VERT_CS", 5001, "tiff_vert_cs_codes"),
        ("ORTHO_VERT_CS", 5101, "tiff_ortho_vert_cs_codes"),
    ]
    for gname, offset, cname in str_tables:
        arr = parse_string_array(text, cname)
        lines.append(f"const {gname}_OFFSET: i32 = {offset}")
        lines.append(f"const {gname}_CODES: [{len(arr)}]&'static [u8] = {{")
        for s in arr:
            lines.append(f"  {silk_str(s)},")
        lines.append("}")
        lines.append("")

    for gname, cname in [("PROJ_CS_TYPE", "tiff_proj_cs_type_codes"), ("PROJECTION", "tiff_projection_codes")]:
        kv = parse_kv_array(text, cname)
        lines.append(f"const {gname}_CODES: [{len(kv)}]GeoCodeEntry = {{")
        for k, v in kv:
            lines.append(f"  {{ .key = {k}, .name = {silk_str(v)} }},")
        lines.append("}")
        lines.append("")

    lines += [
        "fn lookupCode(table: &[GeoCodeEntry], key: u16) -> Option<&'static [u8]> {",
        "  var lo: usize = 0",
        "  var hi = table.len",
        "  while (lo < hi) {",
        "    const mid = lo + (hi - lo) / 2",
        "    if (table[mid].key == key) return .Some(table[mid].name)",
        "    if (table[mid].key < key) lo = mid + 1",
        "    else hi = mid",
        "  }",
        "  return .None",
        "}",
        "",
        "fn lookupRange(table: &[&'static [u8]], offset: i32, val: i32) -> Option<&'static [u8]> {",
        "  if (val < offset) return .None",
        "  const idx = @cast<usize>(val - offset)",
        "  if (idx >= table.len || table[idx].len == 0) return .None",
        "  return .Some(table[idx])",
        "}",
        "",
        "pub fn getGeoKeyName(key: i32) -> Option<&'static [u8]> {",
        "  if (key >= VERT_KEY_OFFSET && @cast<usize>(key - VERT_KEY_OFFSET) < VERT_KEYS[..].len) return .Some(VERT_KEYS[@cast<usize>(key - VERT_KEY_OFFSET)].name)",
        "  if (key >= PROJ_KEY_OFFSET && @cast<usize>(key - PROJ_KEY_OFFSET) < PROJ_KEYS[..].len) return .Some(PROJ_KEYS[@cast<usize>(key - PROJ_KEY_OFFSET)].name)",
        "  if (key >= GEOG_KEY_OFFSET && @cast<usize>(key - GEOG_KEY_OFFSET) < GEOG_KEYS[..].len) return .Some(GEOG_KEYS[@cast<usize>(key - GEOG_KEY_OFFSET)].name)",
        "  if (key >= CONF_KEY_OFFSET && @cast<usize>(key - CONF_KEY_OFFSET) < CONF_KEYS[..].len) return .Some(CONF_KEYS[@cast<usize>(key - CONF_KEY_OFFSET)].name)",
        "  return .None",
        "}",
        "",
        "pub fn getGeoKeyType(key: i32) -> i32 {",
        "  if (key >= VERT_KEY_OFFSET && @cast<usize>(key - VERT_KEY_OFFSET) < VERT_KEYS[..].len) return VERT_KEYS[@cast<usize>(key - VERT_KEY_OFFSET)].kind",
        "  if (key >= PROJ_KEY_OFFSET && @cast<usize>(key - PROJ_KEY_OFFSET) < PROJ_KEYS[..].len) return PROJ_KEYS[@cast<usize>(key - PROJ_KEY_OFFSET)].kind",
        "  if (key >= GEOG_KEY_OFFSET && @cast<usize>(key - GEOG_KEY_OFFSET) < GEOG_KEYS[..].len) return GEOG_KEYS[@cast<usize>(key - GEOG_KEY_OFFSET)].kind",
        "  if (key >= CONF_KEY_OFFSET && @cast<usize>(key - CONF_KEY_OFFSET) < CONF_KEYS[..].len) return CONF_KEYS[@cast<usize>(key - CONF_KEY_OFFSET)].kind",
        "  return -1",
        "}",
        "",
        "pub fn getGeoKeyVal(key: i32, val: u16) -> Option<&'static [u8]> {",
        "  if (val == 0) return .Some(\"undefined\")",
        "  if (val == 32767) return .Some(\"User-Defined\")",
        "  const v = @cast<i32>(val)",
        "  if (key == 1024) return lookupRange(GT_MODEL_TYPE_CODES[..], GT_MODEL_TYPE_OFFSET, v)",
        "  if (key == 1025) return lookupRange(GT_RASTER_TYPE_CODES[..], GT_RASTER_TYPE_OFFSET, v)",
        "  if (key == 2052 || key == 3076 || key == 4099) return lookupRange(LINEAR_UNIT_CODES[..], LINEAR_UNIT_OFFSET, v)",
        "  if (key == 2054 || key == 2060) return lookupRange(ANGULAR_UNIT_CODES[..], ANGULAR_UNIT_OFFSET, v)",
        "  if (key == 2048) {",
        "    if let .Some(s) = lookupRange(GCS_TYPE_CODES[..], GCS_TYPE_OFFSET, v) { return .Some(s) }",
        "    return lookupRange(GCSE_TYPE_CODES[..], GCSE_TYPE_OFFSET, v)",
        "  }",
        "  if (key == 2050) {",
        "    if let .Some(s) = lookupRange(GEODETIC_DATUM_CODES[..], GEODETIC_DATUM_OFFSET, v) { return .Some(s) }",
        "    return lookupRange(GEODETIC_DATUM_E_CODES[..], GEODETIC_DATUM_E_OFFSET, v)",
        "  }",
        "  if (key == 2056) return lookupRange(ELLIPSOID_CODES[..], ELLIPSOID_OFFSET, v)",
        "  if (key == 2051) return lookupRange(PRIME_MERIDIAN_CODES[..], PRIME_MERIDIAN_OFFSET, v)",
        "  if (key == 3072) return lookupCode(PROJ_CS_TYPE_CODES[..], val)",
        "  if (key == 3074) return lookupCode(PROJECTION_CODES[..], val)",
        "  if (key == 3075) return lookupRange(COORD_TRANS_CODES[..], COORD_TRANS_OFFSET, v)",
        "  if (key == 4096) {",
        "    if let .Some(s) = lookupRange(VERT_CS_CODES[..], VERT_CS_OFFSET, v) { return .Some(s) }",
        "    return lookupRange(ORTHO_VERT_CS_CODES[..], ORTHO_VERT_CS_OFFSET, v)",
        "  }",
        "  return .None",
        "}",
        "",
    ]

    Path(sys.argv[2]).write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    main()
