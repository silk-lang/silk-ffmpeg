#!/usr/bin/env python3
"""Generate packages/formats/mxf_mux/src/tables.silk from FFmpeg 9.1 libavformat/{mxf.h,mxf.c,mxfenc.c}."""

from pathlib import Path
import re
import sys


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


def parse_hex16(body: str) -> list[int]:
    vals = [int(x, 16) for x in re.findall(r"0[xX][0-9a-fA-F]+", body)]
    assert len(vals) == 16, f"expected 16 bytes, got {len(vals)}: {body}"
    return vals


def fmt_uid(vals: list[int]) -> str:
    return "{ " + ", ".join(f"0x{v:02X}" for v in vals) + " }"


def main() -> int:
    ff = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache/silk-ffmpeg/ffmpeg-9.1"
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("packages/formats/mxf_mux/src/tables.silk")

    mxf_h = (ff / "libavformat/mxf.h").read_text(encoding="utf-8")
    mxf_c = (ff / "libavformat/mxf.c").read_text(encoding="utf-8")
    mxfenc_c = (ff / "libavformat/mxfenc.c").read_text(encoding="utf-8")

    # Resolve MasteringDisplay prefix macro
    md_prefix = [int(x, 16) for x in re.findall(r"0x[0-9a-fA-F]+", re.search(r"#define FF_MXF_MasteringDisplay_PREFIX\s+([^\n]+)", mxf_h).group(1))]
    md_macros = {
        "FF_MXF_MasteringDisplayPrimaries": md_prefix + [0x01, 0x00, 0x00],
        "FF_MXF_MasteringDisplayWhitePointChromaticity": md_prefix + [0x02, 0x00, 0x00],
        "FF_MXF_MasteringDisplayMaximumLuminance": md_prefix + [0x03, 0x00, 0x00],
        "FF_MXF_MasteringDisplayMinimumLuminance": md_prefix + [0x04, 0x00, 0x00],
    }

    def single_uid(src: str, name: str) -> str:
        m = re.search(rf"\b{re.escape(name)}\s*(?:\[[^\]]*\])?\s*=\s*\{{([^}}]+)\}}", src)
        assert m, name
        vals = [int(x, 16) for x in re.findall(r"0[xX][0-9a-fA-F]+", m.group(1))]
        return f"pub const {name.upper()}: [{len(vals)}]u8 = {{ " + ", ".join(f"0x{v:02X}" for v in vals) + " }"

    def uid_list(src: str, name: str) -> list[list[int]]:
        blk = extract_block(src, name)
        return [parse_hex16(m.group(1)) for m in re.finditer(r"\{([^{}]+)\}", blk)]

    def parse_codec_ul_table(src: str, name: str, id_map: dict[str, int]) -> list[tuple[list[int], int]]:
        blk = extract_block(src, name)
        rows = []
        for m in re.finditer(r"\{\s*\{([^{}]+)\}\s*,\s*\d+\s*,\s*([A-Z0-9_]+)\s*\}", blk):
            rows.append((parse_hex16(m.group(1)), id_map[m.group(2)]))
        return rows

    data_def_ids = {"AVMEDIA_TYPE_VIDEO": 0, "AVMEDIA_TYPE_AUDIO": 1, "AVMEDIA_TYPE_DATA": 2}
    pri_ids = {
        "AVCOL_PRI_RESERVED0": 0, "AVCOL_PRI_BT709": 1, "AVCOL_PRI_UNSPECIFIED": 2,
        "AVCOL_PRI_BT470M": 4, "AVCOL_PRI_BT470BG": 5, "AVCOL_PRI_SMPTE170M": 6,
        "AVCOL_PRI_SMPTE240M": 7, "AVCOL_PRI_BT2020": 9, "AVCOL_PRI_SMPTE428": 10,
        "AVCOL_PRI_SMPTE431": 11, "AVCOL_PRI_SMPTE432": 12,
    }
    trc_ids = {
        "AVCOL_TRC_RESERVED0": 0, "AVCOL_TRC_BT709": 1, "AVCOL_TRC_UNSPECIFIED": 2,
        "AVCOL_TRC_GAMMA22": 4, "AVCOL_TRC_GAMMA28": 5, "AVCOL_TRC_SMPTE170M": 6,
        "AVCOL_TRC_SMPTE240M": 7, "AVCOL_TRC_LINEAR": 8, "AVCOL_TRC_IEC61966_2_4": 11,
        "AVCOL_TRC_BT1361_ECG": 12, "AVCOL_TRC_BT2020_10": 14, "AVCOL_TRC_BT2020_12": 15,
        "AVCOL_TRC_SMPTE2084": 16, "AVCOL_TRC_SMPTE428": 17, "AVCOL_TRC_ARIB_STD_B67": 18,
    }
    spc_ids = {
        "AVCOL_SPC_RGB": 0, "AVCOL_SPC_BT709": 1, "AVCOL_SPC_UNSPECIFIED": 2,
        "AVCOL_SPC_BT470BG": 5, "AVCOL_SPC_SMPTE170M": 6, "AVCOL_SPC_SMPTE240M": 7,
        "AVCOL_SPC_YCGCO": 8, "AVCOL_SPC_BT2020_NCL": 9,
    }

    lines = [
        "/*",
        " * MXF",
        " * Copyright (c) 2006 SmartJog S.A., Baptiste Coudurier <baptiste dot coudurier at smartjog dot com>",
        " * Copyright (c) 2008 GUCAS, Zhentan Feng <spyfeng at gmail dot com>",
        " * Copyright (c) 2008 Baptiste Coudurier <baptiste dot coudurier at gmail dot com>",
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
        "// Generated from libavformat/mxf.h, libavformat/mxf.c, and libavformat/mxfenc.c (FFmpeg 9.1) by tools/tables/mxf.py. Do not edit.",
        "",
        "pub struct UlEntry { pub uid: [16]u8, pub id: i32 }",
        "pub struct LocalTagPair { pub tag: u16, pub uid: [16]u8 }",
        "pub struct EssenceEntry { pub container: [16]u8, pub element: [16]u8, pub codec: [16]u8, pub descKind: u8 }",
        "pub struct DnxhdUlEntry { pub cid: u32, pub interlaced: bool, pub uid: [16]u8 }",
        "pub struct DvUlEntry { pub container: [16]u8, pub codec: [16]u8 }",
        "pub struct H264UlEntry { pub uid: [16]u8, pub frameSize: i32, pub profile: u8, pub interlaced: bool, pub intraOnly: i8 }",
        "pub struct CprEntry { pub rate: u8, pub num: i32, pub den: i32 }",
        "",
        "pub const DESC_CDCI: u8 = 0",
        "pub const DESC_AES3: u8 = 1",
        "pub const DESC_WAV: u8 = 2",
        "pub const DESC_GENERIC_SOUND: u8 = 3",
        "pub const DESC_S436M_ANC: u8 = 4",
        "",
        "pub const SET_MATERIAL_PACKAGE: u32 = 1",
        "pub const SET_SOURCE_PACKAGE: u32 = 2",
        "pub const SET_SOURCE_CLIP: u32 = 3",
        "pub const SET_TIMECODE_COMPONENT: u32 = 4",
        "pub const SET_SEQUENCE: u32 = 6",
        "pub const SET_MULTIPLE_DESCRIPTOR: u32 = 7",
        "pub const SET_TRACK: u32 = 9",
        "pub const SET_PREFACE: u32 = 11",
        "pub const SET_IDENTIFICATION: u32 = 12",
        "pub const SET_CONTENT_STORAGE: u32 = 13",
        "pub const SET_SUB_DESCRIPTOR: u32 = 14",
        "pub const SET_INDEX_TABLE_SEGMENT: u32 = 15",
        "pub const SET_ESSENCE_CONTAINER_DATA: u32 = 16",
        "pub const SET_TAGGED_VALUE: u32 = 18",
        "pub const SET_TAPE_DESCRIPTOR: u32 = 19",
        "pub const SET_AVC_SUB_DESCRIPTOR: u32 = 20",
        "pub const SET_FFV1_SUB_DESCRIPTOR: u32 = 24",
        "pub const SET_JPEG2000_SUB_DESCRIPTOR: u32 = 25",
        "",
        "pub const INDEX_MPEG2: usize = 0",
        "pub const INDEX_AES3: usize = 1",
        "pub const INDEX_WAV: usize = 2",
        "pub const INDEX_D10_VIDEO: usize = 3",
        "pub const INDEX_D10_AUDIO: usize = 4",
        "pub const INDEX_DV: usize = 5",
        "pub const INDEX_DNXHD: usize = 6",
        "pub const INDEX_JPEG2000: usize = 7",
        "pub const INDEX_H264: usize = 8",
        "pub const INDEX_S436M: usize = 9",
        "pub const INDEX_PRORES: usize = 10",
        "pub const INDEX_FFV1: usize = 11",
        "",
        single_uid(mxf_c, "ff_mxf_random_index_pack_key"),
    ]

    for key in [
        "product_uid", "uuid_base", "umid_ul", "op1a_ul", "opatom_ul",
        "footer_partition_key", "primer_pack_key", "index_table_segment_key",
        "header_open_partition_key", "header_closed_partition_key", "klv_fill_key",
        "body_partition_key", "mxf_rgba_descriptor_key", "header_metadata_key",
        "multiple_desc_ul", "smpte_12m_timecode_track_data_ul",
        "mxf_s436m_anc_descriptor_key", "mxf_mpegvideo_descriptor_key",
        "mxf_wav_descriptor_key", "mxf_aes3_descriptor_key",
        "mxf_cdci_descriptor_key", "mxf_generic_sound_descriptor_key",
        "mxf_avc_subdescriptor_key", "mxf_ffv1_subdescriptor_key",
        "mxf_jpeg2000_subdescriptor_key", "mxf_indirect_value_utf16le",
        "system_metadata_pack_key", "system_metadata_package_set_key",
    ]:
        lines.append(single_uid(mxfenc_c, key))

    # Essence container ULs (12 entries)
    desc_map = {
        "mxf_write_cdci_desc": "DESC_CDCI",
        "mxf_write_aes3_desc": "DESC_AES3",
        "mxf_write_wav_desc": "DESC_WAV",
        "mxf_write_generic_sound_desc": "DESC_GENERIC_SOUND",
        "mxf_write_s436m_anc_desc": "DESC_S436M_ANC",
    }
    ec_blk = extract_block(mxfenc_c, "mxf_essence_container_uls[]")
    ec_rows = re.findall(r"\{\s*\{([^{}]+)\}\s*,\s*\{([^{}]+)\}\s*,\s*\{([^{}]+)\}\s*,\s*([a-z0-9_]+)\s*\}", ec_blk)
    assert len(ec_rows) == 12, len(ec_rows)
    lines.append(f"\npub const ESSENCE_CONTAINERS: [{len(ec_rows)}]EssenceEntry = {{")
    for c, e, k, fn in ec_rows:
        lines.append(f"  {{ {fmt_uid(parse_hex16(c))}, {fmt_uid(parse_hex16(e))}, {fmt_uid(parse_hex16(k))}, {desc_map[fn]} }},")
    lines.append("}")

    for name, cname in [
        ("D10_CODEC_ULS", "mxf_d10_codec_uls[]"),
        ("D10_CONTAINER_ULS", "mxf_d10_container_uls[]"),
        ("FFV1_CODEC_ULS", "mxf_ffv1_codec_uls[]"),
        ("MPEG2_CODEC_ULS", "mxf_mpeg2_codec_uls[]"),
    ]:
        us = uid_list(mxfenc_c, cname)
        lines.append(f"\npub const {name}: [{len(us)}][16]u8 = {{")
        for u in us:
            lines.append(f"  {fmt_uid(u)},")
        lines.append("}")

    # ProRes codec ULs (6 entries, matching AV_PROFILE_PRORES_* = 0..5)
    pr_blk = extract_block(mxfenc_c, "mxf_prores_codec_uls[]")
    pr_rows = re.findall(r"\{\s*AV_PROFILE_PRORES_[A-Z0-9_]+\s*,\s*\{([^{}]+)\}\s*\}", pr_blk)
    assert len(pr_rows) == 6
    lines.append(f"\npub const PRORES_CODEC_ULS: [{len(pr_rows)}][16]u8 = {{")
    for u in pr_rows:
        lines.append(f"  {fmt_uid(parse_hex16(u))},")
    lines.append("}")

    # DNxHD codec ULs
    dx_blk = extract_block(mxfenc_c, "mxf_dnxhd_codec_uls[]")
    dx_rows = re.findall(r"\{\s*(\d+)\s*,\s*(\d+)\s*,\s*\{([^{}]+)\}\s*\}", dx_blk)
    lines.append(f"\npub const DNXHD_CODEC_ULS: [{len(dx_rows)}]DnxhdUlEntry = {{")
    for cid, il, u in dx_rows:
        lines.append(f"  {{ {cid}, {'true' if int(il) else 'false'}, {fmt_uid(parse_hex16(u))} }},")
    lines.append("}")

    # DV ULs
    dv_blk = re.sub(r"//[^\n]*", "", extract_block(mxfenc_c, "mxf_dv_uls[]"))
    dv_rows = re.findall(r"\{\s*\{([^{}]+)\}\s*,\s*\{([^{}]+)\}\s*,?\s*\}", dv_blk)
    assert len(dv_rows) == 10, f"expected 10 DV ULs, got {len(dv_rows)}"
    lines.append(f"\npub const DV_ULS: [{len(dv_rows)}]DvUlEntry = {{")
    for c, k in dv_rows:
        lines.append(f"  {{ {fmt_uid(parse_hex16(c))}, {fmt_uid(parse_hex16(k))} }},")
    lines.append("}")

    # H264 ULs
    h_blk = extract_block(mxfenc_c, "mxf_h264_codec_uls[]")
    h_rows = re.findall(r"\{\s*\{([^{}]+)\}\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(-?\d+)\s*\}", h_blk)
    lines.append(f"\npub const H264_CODEC_ULS: [{len(h_rows)}]H264UlEntry = {{")
    for u, fsz, prof, il, io in h_rows:
        lines.append(f"  {{ {fmt_uid(parse_hex16(u))}, {fsz}, {prof}, {'true' if int(il) else 'false'}, {io} }},")
    lines.append("}")

    # Local tag batch
    lt_blk = extract_block(mxfenc_c, "mxf_local_tag_batch[]")
    lt_rows = []
    for m in re.finditer(r"\{\s*(0x[0-9a-fA-F]+)\s*,\s*(\{[^{}]+\}|FF_MXF_MasteringDisplay[A-Za-z]+)\s*\}", lt_blk):
        tag = int(m.group(1), 16)
        raw = m.group(2)
        uid = md_macros[raw] if raw in md_macros else parse_hex16(raw)
        lt_rows.append((tag, uid))
    lines.append(f"\npub const LOCAL_TAG_BATCH: [{len(lt_rows)}]LocalTagPair = {{")
    for tag, uid in lt_rows:
        lines.append(f"  {{ 0x{tag:04X}, {fmt_uid(uid)} }},")
    lines.append("}")

    # Shared ULs from mxf.c
    for name, cname, mp in [
        ("DATA_DEF_ULS", "ff_mxf_data_definition_uls[]", data_def_ids),
        ("COLOR_PRIMARIES_ULS", "ff_mxf_color_primaries_uls[]", pri_ids),
        ("COLOR_TRC_ULS", "ff_mxf_color_trc_uls[]", trc_ids),
        ("COLOR_SPACE_ULS", "ff_mxf_color_space_uls[]", spc_ids),
    ]:
        rows = parse_codec_ul_table(mxf_c, cname, mp)
        lines.append(f"\npub const {name}: [{len(rows)}]UlEntry = {{")
        for u, i in rows:
            lines.append(f"  {{ {fmt_uid(u)}, {i} }},")
        lines.append("}")

    # Content package rates
    cpr_blk = extract_block(mxf_c, "mxf_content_package_rates[]")
    cpr_rows = re.findall(r"\{\s*(\d+)\s*,\s*\{\s*(\d+)\s*,\s*(\d+)\s*\}\s*\}", cpr_blk)
    lines.append(f"\npub const CONTENT_PACKAGE_RATES: [{len(cpr_rows)}]CprEntry = {{")
    for rate, num, den in cpr_rows:
        lines.append(f"  {{ {rate}, {num}, {den} }},")
    lines.append("}")
    lines.append("")

    out.write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {out} ({len(lt_rows)} local tags, {len(ec_rows)} essence containers, {len(cpr_rows)} rates)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
