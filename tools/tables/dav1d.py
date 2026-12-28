#!/usr/bin/env python3
"""dav1d.py DAV1D_SRC OUT_DIR: generates Silk table files from dav1d 1.5.3.

Compiles small C dumpers against the unmodified dav1d headers/tables so that
every macro expansion (CDF*, ALIGN, designated initializers) is exact.
"""

import os
import subprocess
import sys
import tempfile
from pathlib import Path

if len(sys.argv) != 3:
    sys.exit("usage: dav1d.py DAV1D_SRC OUT_DIR")

dav1d = Path(sys.argv[1]).resolve()
out_dir = Path(sys.argv[2]).resolve()
out_dir.mkdir(parents=True, exist_ok=True)

BSD_HEADER = """/*
 * Copyright © 2018-2025, VideoLAN and dav1d authors
 * Copyright © 2018, Two Orioles, LLC
 * All rights reserved.
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice, this
 *    list of conditions and the following disclaimer.
 *
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the documentation
 *    and/or other materials provided with the distribution.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
 * AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
 * IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
 * ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE
 * LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
 * CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
 * SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
 * INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
 * CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
 * ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
 * POSSIBILITY OF SUCH DAMAGE.
 */
"""

CONFIG_H = """#pragma once
#define ARCH_X86 0
#define ARCH_X86_32 0
#define ARCH_X86_64 0
#define ARCH_AARCH64 0
#define ARCH_ARM 0
#define ARCH_PPC64LE 0
#define ARCH_RISCV 0
#define ARCH_LOONGARCH 0
#define HAVE_ASM 0
#define HAVE_C11_GENERIC 1
#define HAVE_ALIGNED_ALLOC 1
#define HAVE_POSIX_MEMALIGN 1
#define CONFIG_8BPC 1
#define CONFIG_16BPC 1
#define CONFIG_LOG 0
#define TRIM_DSP_FUNCTIONS 0
"""

DUMPER_C = r"""
#include <stdio.h>
#include <stdint.h>
#include <string.h>
#include "config.h"
#include "src/levels.h"
#include "src/tables.h"
#include "src/dequant_tables.h"
#include "src/scan.h"
#include "src/qm.h"
#include "src/cdf.h"

static void emit_u8_1d(const char *name, const uint8_t *a, int n) {
    printf("pub const %s: [%d]u8 = {", name, n);
    for (int i = 0; i < n; i++) printf("%s%u", i ? ", " : " ", a[i]);
    printf(" }\n");
}

static void emit_i8_1d(const char *name, const int8_t *a, int n) {
    printf("pub const %s: [%d]i8 = {", name, n);
    for (int i = 0; i < n; i++) printf("%s%d", i ? ", " : " ", a[i]);
    printf(" }\n");
}

static void emit_u16_1d(const char *name, const uint16_t *a, int n) {
    printf("pub const %s: [%d]u16 = {", name, n);
    for (int i = 0; i < n; i++) printf("%s%u", i ? ", " : " ", a[i]);
    printf(" }\n");
}

static void emit_i16_1d(const char *name, const int16_t *a, int n) {
    printf("pub const %s: [%d]i16 = {", name, n);
    for (int i = 0; i < n; i++) printf("%s%d", i ? ", " : " ", a[i]);
    printf(" }\n");
}

#define EMIT_2D(type_fn, fmt, name, arr, d0, d1) do { \
    printf("pub const %s: [%d][%d]%s = {\n", name, d0, d1, type_fn); \
    for (int i = 0; i < d0; i++) { \
        printf("  {"); \
        for (int j = 0; j < d1; j++) printf("%s" fmt, j ? ", " : " ", (arr)[i][j]); \
        printf(" },\n"); \
    } \
    printf("}\n"); \
} while (0)

#define EMIT_3D(type_fn, fmt, name, arr, d0, d1, d2) do { \
    printf("pub const %s: [%d][%d][%d]%s = {\n", name, d0, d1, d2, type_fn); \
    for (int i = 0; i < d0; i++) { \
        printf("  {\n"); \
        for (int j = 0; j < d1; j++) { \
            printf("    {"); \
            for (int k = 0; k < d2; k++) printf("%s" fmt, k ? ", " : " ", (arr)[i][j][k]); \
            printf(" },\n"); \
        } \
        printf("  },\n"); \
    } \
    printf("}\n"); \
} while (0)

#define EMIT_4D(type_fn, fmt, name, arr, d0, d1, d2, d3) do { \
    printf("pub const %s: [%d][%d][%d][%d]%s = {\n", name, d0, d1, d2, d3, type_fn); \
    for (int l = 0; l < d0; l++) { \
        printf("  {\n"); \
        for (int i = 0; i < d1; i++) { \
            printf("    {\n"); \
            for (int j = 0; j < d2; j++) { \
                printf("      {"); \
                for (int k = 0; k < d3; k++) printf("%s" fmt, k ? ", " : " ", (arr)[l][i][j][k]); \
                printf(" },\n"); \
            } \
            printf("    },\n"); \
        } \
        printf("  },\n"); \
    } \
    printf("}\n"); \
} while (0)

static void dump_tables(void) {
    dav1d_init_last_nonzero_col_from_eob_tables();
    printf("pub struct TxfmInfo {\n");
    printf("  pub w: u8, pub h: u8, pub lw: u8, pub lh: u8, pub min: u8, pub max: u8, pub sub: u8, pub ctx: u8,\n");
    printf("}\n\n");

    EMIT_3D("u8", "%u", "AL_PART_CTX", dav1d_al_part_ctx, 2, N_BL_LEVELS, N_PARTITIONS);
    EMIT_3D("u8", "%u", "BLOCK_SIZES", dav1d_block_sizes, N_BL_LEVELS, N_PARTITIONS, 2);
    EMIT_2D("u8", "%u", "BLOCK_DIMENSIONS", dav1d_block_dimensions, N_BS_SIZES, 4);

    printf("pub const TXFM_DIMENSIONS: [%d]TxfmInfo = {\n", N_RECT_TX_SIZES);
    for (int i = 0; i < N_RECT_TX_SIZES; i++) {
        const TxfmInfo *t = &dav1d_txfm_dimensions[i];
        printf("  { %u, %u, %u, %u, %u, %u, %u, %u },\n", t->w, t->h, t->lw, t->lh, t->min, t->max, t->sub, t->ctx);
    }
    printf("}\n");

    EMIT_2D("u8", "%u", "MAX_TXFM_SIZE_FOR_BS", dav1d_max_txfm_size_for_bs, N_BS_SIZES, 4);
    emit_u8_1d("TXTP_FROM_UVMODE", dav1d_txtp_from_uvmode, N_UV_INTRA_PRED_MODES);
    EMIT_2D("u8", "%u", "COMP_INTER_PRED_MODES", dav1d_comp_inter_pred_modes, N_COMP_INTER_PRED_MODES, 2);
    emit_u8_1d("PARTITION_TYPE_COUNT", dav1d_partition_type_count, N_BL_LEVELS);
    emit_u8_1d("TX_TYPES_PER_SET", dav1d_tx_types_per_set, 40);
    emit_u8_1d("FILTER_MODE_TO_Y_MODE", dav1d_filter_mode_to_y_mode, 5);
    emit_u8_1d("YMODE_SIZE_CONTEXT", dav1d_ymode_size_context, N_BS_SIZES);
    EMIT_3D("u8", "%u", "LO_CTX_OFFSETS", dav1d_lo_ctx_offsets, 3, 5, 5);
    EMIT_2D("u8", "%u", "SKIP_CTX", dav1d_skip_ctx, 5, 5);
    emit_u8_1d("TX_TYPE_CLASS", dav1d_tx_type_class, N_TX_TYPES_PLUS_LL);
    EMIT_2D("u8", "%u", "FILTER_2D", dav1d_filter_2d, DAV1D_N_FILTERS, DAV1D_N_FILTERS);
    EMIT_2D("u8", "%u", "FILTER_DIR", dav1d_filter_dir, N_2D_FILTERS, 2);
    emit_u8_1d("INTRA_MODE_CONTEXT", dav1d_intra_mode_context, N_INTRA_PRED_MODES);
    emit_u8_1d("WEDGE_CTX_LUT", dav1d_wedge_ctx_lut, N_BS_SIZES);
    EMIT_2D("i8", "%d", "CDEF_DIRECTIONS", dav1d_cdef_directions, 12, 2);
    EMIT_2D("u16", "%u", "SGR_PARAMS", dav1d_sgr_params, 16, 2);
    emit_u8_1d("SGR_X_BY_X", dav1d_sgr_x_by_x, 256);
    EMIT_3D("i8", "%d", "MC_SUBPEL_FILTERS", dav1d_mc_subpel_filters, 6, 15, 8);
    EMIT_2D("i8", "%d", "MC_WARP_FILTER", dav1d_mc_warp_filter, 193, 8);
    EMIT_2D("i8", "%d", "RESIZE_FILTER", dav1d_resize_filter, 64, 8);
    emit_u8_1d("SM_WEIGHTS", dav1d_sm_weights, 128);
    emit_u16_1d("DR_INTRA_DERIVATIVE", dav1d_dr_intra_derivative, 44);
    EMIT_2D("i8", "%d", "FILTER_INTRA_TAPS", dav1d_filter_intra_taps, 5, 64);
    emit_u8_1d("OBMC_MASKS", dav1d_obmc_masks, 64);
    emit_i16_1d("GAUSSIAN_SEQUENCE", dav1d_gaussian_sequence, 2048);
    EMIT_3D("u16", "%u", "DQ_TBL", dav1d_dq_tbl, 3, QINDEX_RANGE, 2);

    // Emit unique scan tables and index mapping
    const int scan_idx[N_RECT_TX_SIZES] = {
        0, 1, 2, 3, 3, // 4x4, 8x8, 16x16, 32x32, 64x64
        4, 5, 6, 7, 8, 9, 3, 3, 10, 11, 12, 13, 8, 9
    };
    const int scan_tx[14] = {
        TX_4X4, TX_8X8, TX_16X16, TX_32X32,
        RTX_4X8, RTX_8X4, RTX_8X16, RTX_16X8, RTX_16X32, RTX_32X16,
        RTX_4X16, RTX_16X4, RTX_8X32, RTX_32X8
    };
    const int scan_sz[14] = { 16, 64, 256, 1024, 32, 32, 128, 128, 512, 512, 64, 64, 256, 256 };
    const char *scan_names[14] = {
        "SCAN_4X4", "SCAN_8X8", "SCAN_16X16", "SCAN_32X32",
        "SCAN_4X8", "SCAN_8X4", "SCAN_8X16", "SCAN_16X8", "SCAN_16X32", "SCAN_32X16",
        "SCAN_4X16", "SCAN_16X4", "SCAN_8X32", "SCAN_32X8"
    };
    const char *lnc_names[14] = {
        "LNC_4X4", "LNC_8X8", "LNC_16X16", "LNC_32X32",
        "LNC_4X8", "LNC_8X4", "LNC_8X16", "LNC_16X8", "LNC_16X32", "LNC_32X16",
        "LNC_4X16", "LNC_16X4", "LNC_8X32", "LNC_32X8"
    };
    for (int i = 0; i < 14; i++) {
        emit_u16_1d(scan_names[i], dav1d_scans[scan_tx[i]], scan_sz[i]);
        emit_u8_1d(lnc_names[i], dav1d_last_nonzero_col_from_eob[scan_tx[i]], scan_sz[i]);
    }
    (void)scan_idx;
}

static void dump_qm(void) {
    dav1d_init_qm_tables();
    // Emit only the two base tables; qm.silk expands them via untriangle/subsample/transpose.
    // Wait: we access them directly by #include-ing src/qm.c in a separate TU.
    extern const uint8_t qm_tbl_32x16_exp[15][2][512];
    extern const uint8_t qm_tbl_32x32_t_exp[15][2][528];
    EMIT_3D("u8", "%u", "QM_TBL_32X16", qm_tbl_32x16_exp, 15, 2, 512);
    EMIT_3D("u8", "%u", "QM_TBL_32X32_T", qm_tbl_32x32_t_exp, 15, 2, 528);
}

static void dump_cdf(void);

int main(int argc, char **argv) {
    if (argc < 2) return 1;
    if (!strcmp(argv[1], "tables")) dump_tables();
    else if (!strcmp(argv[1], "qm")) dump_qm();
    else if (!strcmp(argv[1], "cdf")) dump_cdf();
    else return 1;
    return 0;
}

// Stubs for cdf.c / qm.c linking
void dav1d_ref_dec(Dav1dRef **ref) { (void)ref; }
Dav1dRef *dav1d_ref_create_using_pool(Dav1dMemPool *pool, size_t size) { (void)pool; (void)size; return NULL; }
"""

# Include qm.c directly inside a wrapper to expose static qm_tbl_32x16 / qm_tbl_32x32_t
QM_WRAP_C = """
#include "src/qm.c"
const uint8_t qm_tbl_32x16_exp[15][2][512];
const uint8_t qm_tbl_32x32_t_exp[15][2][528];
void copy_qm_bases(void) {
    memcpy((void*)qm_tbl_32x16_exp, qm_tbl_32x16, sizeof(qm_tbl_32x16));
    memcpy((void*)qm_tbl_32x32_t_exp, qm_tbl_32x32_t, sizeof(qm_tbl_32x32_t));
}
"""

# Include cdf.c directly to emit default_cdf and default_coef_cdf
CDF_WRAP_C = r"""
#include <stdio.h>
#include "src/cdf.c"

#define C1D(name, arr, n) do { \
    printf("  .%s = {", name); \
    for (int i = 0; i < (n); i++) printf("%s%u", i ? ", " : " ", (arr)[i]); \
    printf(" },\n"); \
} while (0)

#define C2D(name, arr, d0, d1) do { \
    printf("  .%s = {\n", name); \
    for (int i = 0; i < (d0); i++) { \
        printf("    {"); \
        for (int j = 0; j < (d1); j++) printf("%s%u", j ? ", " : " ", (arr)[i][j]); \
        printf(" },\n"); \
    } \
    printf("  },\n"); \
} while (0)

#define C3D(name, arr, d0, d1, d2) do { \
    printf("  .%s = {\n", name); \
    for (int i = 0; i < (d0); i++) { \
        printf("    {\n"); \
        for (int j = 0; j < (d1); j++) { \
            printf("      {"); \
            for (int k = 0; k < (d2); k++) printf("%s%u", k ? ", " : " ", (arr)[i][j][k]); \
            printf(" },\n"); \
        } \
        printf("    },\n"); \
    } \
    printf("  },\n"); \
} while (0)

#define C4D(name, arr, d0, d1, d2, d3) do { \
    printf("  .%s = {\n", name); \
    for (int l = 0; l < (d0); l++) { \
        printf("    {\n"); \
        for (int i = 0; i < (d1); i++) { \
            printf("      {\n"); \
            for (int j = 0; j < (d2); j++) { \
                printf("        {"); \
                for (int k = 0; k < (d3); k++) printf("%s%u", k ? ", " : " ", (arr)[l][i][j][k]); \
                printf(" },\n"); \
            } \
            printf("      },\n"); \
        } \
        printf("    },\n"); \
    } \
    printf("  },\n"); \
} while (0)

static void emit_mv_comp(const char *name, const CdfMvComponent *c) {
    printf("  .%s = {\n", name);
    C1D("classes", c->classes, 16);
    C1D("sign", c->sign, 2);
    C1D("class0", c->class0, 2);
    C2D("class0Fp", c->class0_fp, 2, 4);
    C1D("class0Hp", c->class0_hp, 2);
    C2D("classN", c->classN, 10, 2);
    C1D("classNFp", c->classN_fp, 4);
    C1D("classNHp", c->classN_hp, 2);
    printf("  },\n");
}

void dump_cdf(void) {
    const CdfModeContext *m = &default_cdf.m;
    printf("pub const DEFAULT_CDF_M: CdfModeContext = {\n");
    C3D("uvMode", m->uv_mode, 2, N_INTRA_PRED_MODES, N_UV_INTRA_PRED_MODES + 2);
    C3D("partition", m->partition, N_BL_LEVELS, 4, N_PARTITIONS + 6);
    C2D("cflAlpha", m->cfl_alpha, 6, 16);
    C2D("txtpInter1", m->txtp_inter1, 2, 16);
    C1D("txtpInter2", m->txtp_inter2, 16);
    C3D("txtpIntra1", m->txtp_intra1, 2, N_INTRA_PRED_MODES, 8);
    C3D("txtpIntra2", m->txtp_intra2, 3, N_INTRA_PRED_MODES, 8);
    C1D("cflSign", m->cfl_sign, 8);
    C2D("angleDelta", m->angle_delta, 8, 8);
    C1D("filterIntra", m->filter_intra, 8);
    C2D("segId", m->seg_id, 3, DAV1D_MAX_SEGMENTS);
    C3D("palSz", m->pal_sz, 2, 7, 8);
    C4D("colorMap", m->color_map, 2, 7, 5, 8);
    C3D("txsz", m->txsz, N_TX_SIZES - 1, 3, 4);
    C1D("deltaQ", m->delta_q, 4);
    C2D("deltaLf", m->delta_lf, 5, 4);
    C1D("restoreSwitchable", m->restore_switchable, 4);
    C1D("restoreWiener", m->restore_wiener, 2);
    C1D("restoreSgrproj", m->restore_sgrproj, 2);
    C2D("txtpInter3", m->txtp_inter3, 4, 2);
    C2D("useFilterIntra", m->use_filter_intra, N_BS_SIZES, 2);
    C3D("txpart", m->txpart, 7, 3, 2);
    C2D("skip", m->skip, 3, 2);
    C3D("palY", m->pal_y, 7, 3, 2);
    C2D("palUv", m->pal_uv, 2, 2);
    C1D("intrabc", m->intrabc, 2);
    C2D("yMode", m->y_mode, 4, N_INTRA_PRED_MODES + 3);
    C2D("wedgeIdx", m->wedge_idx, 9, 16);
    C2D("compInterMode", m->comp_inter_mode, 8, N_COMP_INTER_PRED_MODES);
    C3D("filter", m->filter, 2, 8, DAV1D_N_SWITCHABLE_FILTERS + 1);
    C2D("interintraMode", m->interintra_mode, 4, 4);
    C2D("motionMode", m->motion_mode, N_BS_SIZES, 4);
    C2D("skipMode", m->skip_mode, 3, 2);
    C2D("newmvMode", m->newmv_mode, 6, 2);
    C2D("globalmvMode", m->globalmv_mode, 2, 2);
    C2D("refmvMode", m->refmv_mode, 6, 2);
    C2D("drlBit", m->drl_bit, 3, 2);
    C2D("intra", m->intra, 4, 2);
    C2D("comp", m->comp, 5, 2);
    C2D("compDir", m->comp_dir, 5, 2);
    C2D("jntComp", m->jnt_comp, 6, 2);
    C2D("maskComp", m->mask_comp, 6, 2);
    C2D("wedgeComp", m->wedge_comp, 9, 2);
    C3D("ref", m->ref, 6, 3, 2);
    C3D("compFwdRef", m->comp_fwd_ref, 3, 3, 2);
    C3D("compBwdRef", m->comp_bwd_ref, 2, 3, 2);
    C3D("compUniRef", m->comp_uni_ref, 3, 3, 2);
    C2D("segPred", m->seg_pred, 3, 2);
    C2D("interintra", m->interintra, 7, 2);
    C2D("interintraWedge", m->interintra_wedge, 7, 2);
    C2D("obmc", m->obmc, N_BS_SIZES, 2);
    printf("}\n\n");

    printf("pub const DEFAULT_CDF_MV_COMP: CdfMvComponent = {\n");
    C1D("classes", default_cdf.mv.comp.classes, 16);
    C1D("sign", default_cdf.mv.comp.sign, 2);
    C1D("class0", default_cdf.mv.comp.class0, 2);
    C2D("class0Fp", default_cdf.mv.comp.class0_fp, 2, 4);
    C1D("class0Hp", default_cdf.mv.comp.class0_hp, 2);
    C2D("classN", default_cdf.mv.comp.classN, 10, 2);
    C1D("classNFp", default_cdf.mv.comp.classN_fp, 4);
    C1D("classNHp", default_cdf.mv.comp.classN_hp, 2);
    printf("}\n\n");

    printf("pub const DEFAULT_CDF_MV_JOINT: [%d]u16 = {", N_MV_JOINTS);
    for (int i = 0; i < N_MV_JOINTS; i++) printf("%s%u", i ? ", " : " ", default_cdf.mv.joint[i]);
    printf(" }\n\n");

    printf("pub const DEFAULT_CDF_KFYM: [5][5][%d]u16 = {\n", N_INTRA_PRED_MODES + 3);
    for (int i = 0; i < 5; i++) {
        printf("  {\n");
        for (int j = 0; j < 5; j++) {
            printf("    {");
            for (int k = 0; k < N_INTRA_PRED_MODES + 3; k++)
                printf("%s%u", k ? ", " : " ", default_cdf.kfym[i][j][k]);
            printf(" },\n");
        }
        printf("  },\n");
    }
    printf("}\n\n");

    printf("pub const DEFAULT_COEF_CDF: [4]CdfCoefContext = {\n");
    for (int q = 0; q < 4; q++) {
        const CdfCoefContext *c = &default_coef_cdf[q];
        printf("  {\n");
        C3D("eobBin16", c->eob_bin_16, 2, 2, 8);
        C3D("eobBin32", c->eob_bin_32, 2, 2, 8);
        C3D("eobBin64", c->eob_bin_64, 2, 2, 8);
        C3D("eobBin128", c->eob_bin_128, 2, 2, 8);
        C3D("eobBin256", c->eob_bin_256, 2, 2, 16);
        C2D("eobBin512", c->eob_bin_512, 2, 16);
        C2D("eobBin1024", c->eob_bin_1024, 2, 16);
        C4D("eobBaseTok", c->eob_base_tok, N_TX_SIZES, 2, 4, 4);
        C4D("baseTok", c->base_tok, N_TX_SIZES, 2, 41, 4);
        C4D("brTok", c->br_tok, 4, 2, 21, 4);
        C4D("eobHiBit", c->eob_hi_bit, N_TX_SIZES, 2, 9, 2);
        C3D("skip", c->skip, N_TX_SIZES, 13, 2);
        C3D("dcSign", c->dc_sign, 2, 3, 2);
        printf("  },\n");
    }
    printf("}\n");
}
"""

with tempfile.TemporaryDirectory() as td:
    td = Path(td)
    (td / "config.h").write_text(CONFIG_H)
    (td / "dumper.c").write_text(DUMPER_C.replace("dump_qm();", "{ copy_qm_bases(); dump_qm(); }").replace(
        "static void dump_qm(void) {", "extern void copy_qm_bases(void);\nstatic void dump_qm(void) {"
    ))
    (td / "qm_wrap.c").write_text(QM_WRAP_C)
    (td / "cdf_wrap.c").write_text(CDF_WRAP_C)

    # Fix qm_wrap.c to expose copies rather than redeclaring static as extern
    (td / "qm_wrap.c").write_text("""
#include "src/qm.c"
uint8_t qm_tbl_32x16_exp[15][2][512];
uint8_t qm_tbl_32x32_t_exp[15][2][528];
void copy_qm_bases(void) {
    memcpy(qm_tbl_32x16_exp, qm_tbl_32x16, sizeof(qm_tbl_32x16));
    memcpy(qm_tbl_32x32_t_exp, qm_tbl_32x32_t, sizeof(qm_tbl_32x32_t));
}
""")
    (td / "dumper.c").write_text(
        (td / "dumper.c").read_text()
        .replace("extern const uint8_t qm_tbl_32x16_exp", "extern uint8_t qm_tbl_32x16_exp")
        .replace("extern const uint8_t qm_tbl_32x32_t_exp", "extern uint8_t qm_tbl_32x32_t_exp")
        .replace("static void dump_cdf(void);", "extern void dump_cdf(void);")
    )

    exe = td / "dump"
    cmd = [
        "cc", "-O1",
        f"-I{td}", f"-I{dav1d}", f"-I{dav1d / 'include'}",
        str(td / "dumper.c"),
        str(dav1d / "src/tables.c"),
        str(dav1d / "src/dequant_tables.c"),
        str(dav1d / "src/scan.c"),
        str(td / "qm_wrap.c"),
        str(td / "cdf_wrap.c"),
        "-o", str(exe),
    ]
    subprocess.check_call(cmd)

    tables_txt = subprocess.check_output([str(exe), "tables"], text=True)
    qm_txt = subprocess.check_output([str(exe), "qm"], text=True)
    cdf_txt = subprocess.check_output([str(exe), "cdf"], text=True)

    (out_dir / "tables.silk").write_text(
        BSD_HEADER
        + "\n// Port of dav1d 1.5.3 src/tables.c, src/dequant_tables.c, and src/scan.c (generated by tools/tables/dav1d.py).\n\n"
        + tables_txt
        + """
pub fn scanOf(tx: usize) -> &'static [u16] {
  return match tx {
    0 => SCAN_4X4[..], 1 => SCAN_8X8[..], 2 => SCAN_16X16[..], 3 => SCAN_32X32[..], 4 => SCAN_32X32[..],
    5 => SCAN_4X8[..], 6 => SCAN_8X4[..], 7 => SCAN_8X16[..], 8 => SCAN_16X8[..], 9 => SCAN_16X32[..],
    10 => SCAN_32X16[..], 11 => SCAN_32X32[..], 12 => SCAN_32X32[..], 13 => SCAN_4X16[..], 14 => SCAN_16X4[..],
    15 => SCAN_8X32[..], 16 => SCAN_32X8[..], 17 => SCAN_16X32[..], _ => SCAN_32X16[..],
  }
}

pub fn lastNonzeroColFromEobOf(tx: usize) -> &'static [u8] {
  return match tx {
    0 => LNC_4X4[..], 1 => LNC_8X8[..], 2 => LNC_16X16[..], 3 => LNC_32X32[..], 4 => LNC_32X32[..],
    5 => LNC_4X8[..], 6 => LNC_8X4[..], 7 => LNC_8X16[..], 8 => LNC_16X8[..], 9 => LNC_16X32[..],
    10 => LNC_32X16[..], 11 => LNC_32X32[..], 12 => LNC_32X32[..], 13 => LNC_4X16[..], 14 => LNC_16X4[..],
    15 => LNC_8X32[..], 16 => LNC_32X8[..], 17 => LNC_16X32[..], _ => LNC_32X16[..],
  }
}
"""
    )

    (out_dir / "qm_tables.silk").write_text(
        BSD_HEADER
        + "\n// Port of dav1d 1.5.3 src/qm.c (generated by tools/tables/dav1d.py).\n\n"
        + qm_txt
    )

    (out_dir / "cdf_tables.silk").write_text(
        BSD_HEADER
        + "\n// Port of dav1d 1.5.3 src/cdf.c default CDF tables (generated by tools/tables/dav1d.py).\n"
        + "import cdf_types { CdfCoefContext, CdfModeContext, CdfMvComponent }\n\n"
        + cdf_txt
    )

print(f"Wrote tables.silk, qm_tables.silk, cdf_tables.silk to {out_dir}")
