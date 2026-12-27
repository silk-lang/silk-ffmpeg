/* Prints the tables of the AAC decoders as Silk. See tools/tables/run.sh. The argument is the file: core, windows, sbr, ps or usac. This file is
   compiled once with USE_FIXED 0 and once with 1, and the second program prints what the first one leaves out. */
#include <inttypes.h>
#include <stdio.h>
#include <string.h>
#include "config.h"
#include "libavutil/attributes.h"
#include "libavutil/intmath.h"
#include "libavcodec/aac_defines.h"
#if USE_FIXED
#include "libavcodec/aacps_fixed_tablegen.h"
#else
#include "libavcodec/aacps_tablegen.h"
#endif
#include "libavcodec/aacsbrdata.h"
#if !USE_FIXED
#include "libavcodec/aac/aacdec_tab.c"
#include "libavcodec/aacps_common.c"
#endif
#include "libavcodec/sbrdsp.h"
#include "libavutil/softfloat_tables.h"
#include "libavcodec/aactab.h"
static void number(double v)
{
  char s[40];
  snprintf(s, sizeof(s), "%.9g", v);
  if (!strpbrk(s, ".e"))
    strcat(s, ".0");
  printf("%s, ", s);
}
static void floats(const float *p, int n) {
  for (int i = 0; i < n; i++) number(p[i]);
}
static void ints(const int *p, int n) {
  for (int i = 0; i < n; i++) printf("%d, ", p[i]);
}

/* An array of `n` rows that have `m` numbers each. */
#define TABLE(doc, name, type, n, m, value) do { \
        printf("/// %s\npub const " name ": ", doc); \
        if ((m) > 1) printf("[%d][%d]" type " = { ", n, m); else printf("[%d]" type " = { ", n); \
        for (int i = 0; i < (n); i++) { \
            if ((m) > 1) printf("{ "); \
            for (int j = 0; j < (m); j++) printf("%lld, ", (long long)(value)); \
            if ((m) > 1) printf("}, "); \
        } \
        printf("}\n\n"); \
    } while (0)

#if USE_FIXED
#define SAMPLE "i32"
#define SUFFIX "_FIXED"
static void values(const void *p, int n) { ints(p, n); }
#else
#define SAMPLE "f32"
#define SUFFIX ""
static void values(const void *p, int n) { floats(p, n); }
#endif
/* An array of samples, flat or in rows of `m`. */
static void samples(const char *doc, const char *name, const void *p, int n, int m)
{
  printf("/// %s\npub const %s" SUFFIX ": ", doc, name);
  if (m > 1)
    printf("[%d][%d]" SAMPLE " = { ", n, m);
  else
    printf("[%d]" SAMPLE " = { ", n);
  for (int i = 0; i < n; i++) {
    if (m > 1)
      printf("{ ");
    values((const char *)p + 4 * i * m, m);
    if (m > 1)
      printf("}, ");
  }
  printf("}\n\n");
}
#if !USE_FIXED
static void offsets(const char *name, const uint16_t * const *p, const uint8_t *count)
{
  for (int i = 0; i < 13; i++) {
    if (!p[i] || (i && p[i] == p[i - 1]))
      continue;
    printf("const SWB_OFFSETS_%s_%d: [%d]u16 = { ", name, i, count[i] + 1);
    for (int j = 0; j <= count[i]; j++)
      printf("%d, ", p[i][j]);
    printf("}\n");
  }
  printf("/// `ff_swb_offset_%s`, for each index of a sample rate. The number of bands is one less than the length.\n", name);
  printf("pub const SWB_OFFSETS_%s: [13]&'static [u16] = { ", name);
  for (int i = 0, last = 0; i < 13; i++) {
    if (!i || p[i] != p[i - 1])
      last = i;
    if (p[i])
      printf("SWB_OFFSETS_%s_%d[..], ", name, last);
    else
      printf("{}, ");
  }
  printf("}\n\n");
}

static void vlc(int i)
{
  int n = ff_aac_spectral_sizes[i];
  printf("const SPECTRAL_BITS_%d: [%d]u8 = { ", i + 1, n);
  for (int j = 0; j < n; j++)
    printf("%d, ", ff_aac_spectral_bits[i][j]);
  printf("}\nconst SPECTRAL_CODES_%d: [%d]u16 = { ", i + 1, n);
  for (int j = 0; j < n; j++)
    printf("%d, ", ff_aac_spectral_codes[i][j]);
  printf("}\nconst SPECTRAL_SYMBOLS_%d: [%d]u16 = { ", i + 1, n);
  for (int j = 0; j < n; j++)
    printf("%d, ", ff_aac_codebook_vector_idx[i][j]);
  printf("}\n\n");
}

static void list(const char *doc, const char *name, const char *type, const char *entry)
{
  printf("/// %s\npub const %s: [11]&'static [%s] = { ", doc, name, type);
  for (int i = 1; i <= 11; i++)
    printf("%s_%d[..], ", entry, i);
  printf("}\n\n");
}

static void core(void)
{
  ff_aac_float_common_init();
  printf("/// `ff_aac_pow2sf_tab`: 2^((i - 200) / 4).\npub const POWERS_OF_2: [428]f32 = { ");
  floats(ff_aac_pow2sf_tab, 428);
  printf("}\n\n/// `ff_ltp_coef`\npub const LTP_GAINS: [8]f32 = { ");
  floats(ff_ltp_coef, 8);
  printf("}\n\n/// `ff_tns_tmp2_map`, 16 numbers for each entry.\npub const TNS_COEFFICIENTS: [4][16]f32 = { ");
  for (int i = 0; i < 4; i++) {
    static const int n[4] = { 8, 16, 4, 8 };
    printf("{ ");
    floats(ff_tns_tmp2_map[i], n[i]);
    for (int j = n[i]; j < 16; j++)
      printf("0.0, ");
    printf("}, ");
  }
  printf("}\n\n");
  TABLE("`ff_aac_pred_sfb_max`", "PREDICTOR_BANDS", "u8", 13, 1, ff_aac_pred_sfb_max[i]);
  TABLE("`ff_aac_scalefactor_code`", "SCALE_CODES", "u32", 121, 1, ff_aac_scalefactor_code[i]);
  TABLE("`ff_aac_scalefactor_bits`", "SCALE_BITS", "u8", 121, 1, ff_aac_scalefactor_bits[i]);
  for (int i = 0; i < 11; i++)
    vlc(i);
  list("`ff_aac_spectral_bits`", "SPECTRAL_BITS", "u8", "SPECTRAL_BITS");
  list("`ff_aac_spectral_codes`", "SPECTRAL_CODES", "u16", "SPECTRAL_CODES");
  list("`ff_aac_codebook_vector_idx`", "SPECTRAL_SYMBOLS", "u16", "SPECTRAL_SYMBOLS");
  printf("/// `codebook_vector0_vals`\npub const SPECTRAL_VALUES_0: [3]f32 = { ");
  floats(ff_aac_codebook_vector_vals[0], 3);
  printf("}\n/// `codebook_vector4_vals`\npub const SPECTRAL_VALUES_4: [9]f32 = { ");
  floats(ff_aac_codebook_vector_vals[4], 9);
  printf("}\n/// `codebook_vector10_vals`\npub const SPECTRAL_VALUES_10: [16]f32 = { ");
  floats(ff_aac_codebook_vector_vals[10], 16);
  printf("}\n\n");
  offsets("1024", ff_swb_offset_1024, ff_aac_num_swb_1024);
  offsets("960", ff_swb_offset_960, ff_aac_num_swb_960);
  offsets("768", ff_swb_offset_768, ff_aac_num_swb_768);
  offsets("512", ff_swb_offset_512, ff_aac_num_swb_512);
  offsets("480", ff_swb_offset_480, ff_aac_num_swb_480);
  offsets("128", ff_swb_offset_128, ff_aac_num_swb_128);
  offsets("120", ff_swb_offset_120, ff_aac_num_swb_128);
  offsets("96", ff_swb_offset_96, ff_aac_num_swb_96);
  TABLE("`ff_tns_max_bands_1024`", "TNS_BANDS_1024", "u8", 13, 1, ff_tns_max_bands_1024[i]);
  TABLE("`ff_tns_max_bands_512`", "TNS_BANDS_512", "u8", 13, 1, ff_tns_max_bands_512[i]);
  TABLE("`ff_tns_max_bands_480`", "TNS_BANDS_480", "u8", 13, 1, ff_tns_max_bands_480[i]);
  TABLE("`ff_tns_max_bands_128`", "TNS_BANDS_128", "u8", 13, 1, ff_tns_max_bands_128[i]);
  TABLE("`ff_tns_max_bands_usac_1024`", "TNS_BANDS_USAC_1024", "u8", 13, 1, ff_tns_max_bands_usac_1024[i]);
  TABLE("`ff_tns_max_bands_usac_128`", "TNS_BANDS_USAC_128", "u8", 13, 1, ff_tns_max_bands_usac_128[i]);
}

static void usac(void)
{
  TABLE("`ff_aac_ac_msb_cdfs`", "MSB_CDFS", "u16", 64, 17, ff_aac_ac_msb_cdfs[i][j]);
  TABLE("`ff_aac_ac_lsb_cdfs`", "LSB_CDFS", "u16", 3, 4, ff_aac_ac_lsb_cdfs[i][j]);
  TABLE("`ff_aac_ac_lookup_m`", "LOOKUP_M", "u8", 742, 1, ff_aac_ac_lookup_m[i]);
  TABLE("`ff_aac_ac_hash_m`", "HASH_M", "u32", 742, 1, ff_aac_ac_hash_m[i]);
  TABLE("`ff_aac_usac_samplerate`", "USAC_RATES", "i32", 32, 1, ff_aac_usac_samplerate[i]);
  printf("/// `ff_aac_usac_mdst_filt_cur`: for each form of the window and each shape.\npub const MDST_FILTERS: [4][4][7]f32 = { ");
  for (int i = 0; i < 4; i++) {
    printf("{ ");
    for (int j = 0; j < 4; j++) {
      printf("{ ");
      floats(ff_aac_usac_mdst_filt_cur[i][j], 7);
      printf("}, ");
    }
    printf("}, ");
  }
  printf("}\n\n");
  /* Two numbers for each node, which are what follows after a 0 and a 1. */
#define TREE1(c, name) TABLE("`" #c "`", name, "i16", 2 * FF_ARRAY_ELEMS(c), 1, c[i / 2][i % 2])
#define TREE2(c, name, n) TABLE("`" #c "`, one tree of " #n " nodes behind the other.", name, "i16", 4 * n, 1, c[i / 2 / n][i / 2 % n][i % 2])
#define TREE4(c, name, n) TABLE("`" #c "`, one tree of " #n " nodes behind the other.", name, "i16", 8 * n, 1, c[i / 4 / n][i / 2 / n % 2][i / 2 % n][i % 2])
  TREE1(ff_aac_hcod_firstband_CLD, "CLD_FIRST");
  TREE2(ff_aac_hcod1D_CLD, "CLD_1D", 30);
  TREE4(ff_aac_hcod2D_CLD_03, "CLD_2D_3", 15);
  TREE4(ff_aac_hcod2D_CLD_05, "CLD_2D_5", 35);
  TREE4(ff_aac_hcod2D_CLD_07, "CLD_2D_7", 63);
  TREE4(ff_aac_hcod2D_CLD_09, "CLD_2D_9", 99);
  TREE1(ff_aac_hcod_firstband_ICC, "ICC_FIRST");
  TREE1(ff_aac_hcod1D_ICC, "ICC_1D");
  TREE4(ff_aac_hcod2D_ICC_01, "ICC_2D_1", 3);
  TREE4(ff_aac_hcod2D_ICC_03, "ICC_2D_3", 15);
  TREE4(ff_aac_hcod2D_ICC_05, "ICC_2D_5", 35);
  TREE4(ff_aac_hcod2D_ICC_07, "ICC_2D_7", 63);
  TREE1(ff_aac_hcod_firstband_IPD, "IPD_FIRST");
  TREE2(ff_aac_hcod1D_IPD, "IPD_1D", 7);
  TREE4(ff_aac_hcod2D_IPD_01, "IPD_2D_1", 3);
  TREE4(ff_aac_hcod2D_IPD_03, "IPD_2D_3", 15);
  TREE4(ff_aac_hcod2D_IPD_05, "IPD_2D_5", 35);
  TREE4(ff_aac_hcod2D_IPD_07, "IPD_2D_7", 63);
  TREE1(ff_aac_hcod_lav_idx, "LAV_INDEX");
  TREE1(ff_aac_hcod2D_reshape, "RESHAPE");
  TABLE("`ff_aac_lav_tab_XXX`", "LAV", "u8", 3, 4, ff_aac_lav_tab_XXX[i][j]);
}
#endif
int main(int argc, char **argv)
{
  const char *what = argc > 1 ? argv[1] : "";
#if !USE_FIXED
  if (!strcmp(what, "core"))
    core();
  if (!strcmp(what, "usac"))
    usac();
#endif
  if (!strcmp(what, "windows")) {
#if USE_FIXED
    samples("`ff_aac_eld_window_512_fixed`", "ELD_WINDOW_512", ff_aac_eld_window_512_fixed, 1920, 1);
    samples("`ff_aac_eld_window_480_fixed`", "ELD_WINDOW_480", ff_aac_eld_window_480_fixed, 1800, 1);
#else
    samples("`ff_aac_eld_window_512`", "ELD_WINDOW_512", ff_aac_eld_window_512, 1920, 1);
    samples("`ff_aac_eld_window_480`", "ELD_WINDOW_480", ff_aac_eld_window_480, 1800, 1);
#endif
  }
  if (!strcmp(what, "sbr")) {
#if !USE_FIXED
    TABLE("`sbr_offset`: distances of the first band from the lowest one, for each rate.", "START_OFFSETS", "i8", 6, 16, sbr_offset[i][j]);
    int n = 0, total = 0;
    TABLE("`sbr_huffman_nb_codes`", "CODE_COUNTS", "u8", 10, 1, sbr_huffman_nb_codes[i]);
    TABLE("`sbr_vlc_offsets`", "CODE_OFFSETS", "i8", 10, 1, sbr_vlc_offsets[i]);
    for (; n < 10; n++)
      total += sbr_huffman_nb_codes[n];
    TABLE("`sbr_huffman_tab`: the symbol of each code, one table behind the other.", "SYMBOLS", "u8", total, 1, sbr_huffman_tab[i][0]);
    TABLE("The lengths of the codes in `sbr_huffman_tab`.", "LENGTHS", "u8", total, 1, sbr_huffman_tab[i][1]);
#endif
#if USE_FIXED
    TABLE("`av_sqrttbl_sf`: the roots of the numbers from 0.5 to 1.", "ROOTS", "i32", 513, 1, av_sqrttbl_sf[i]);
    TABLE("`av_sqr_exp_multbl_sf`", "ROOT_SCALES", "i32", 2, 1, av_sqr_exp_multbl_sf[i]);
#endif
    samples("`sbr_qmf_window_ds`", "QMF_WINDOW_DS", sbr_qmf_window_ds, 320, 1);
    samples("`sbr_qmf_window_us`", "QMF_WINDOW_US", sbr_qmf_window_us, 640, 1);
    samples("`ff_sbr_noise_table`", "NOISE", AAC_RENAME(ff_sbr_noise_table), 512, 2);
  }
  if (!strcmp(what, "ps")) {
    ps_tableinit();
#if !USE_FIXED
    TABLE("`huff_sizes`", "CODE_COUNTS", "u8", 10, 1, huff_sizes[i]);
    TABLE("`huff_offset`", "CODE_OFFSETS", "i8", 10, 1, huff_offset[i]);
    TABLE("`aacps_huff_tabs`: the symbol of each code, one table behind the other.", "SYMBOLS", "u8", (int)FF_ARRAY_ELEMS(aacps_huff_tabs), 1, aacps_huff_tabs[i][0]);
    TABLE("The lengths of the codes in `aacps_huff_tabs`.", "LENGTHS", "u8", (int)FF_ARRAY_ELEMS(aacps_huff_tabs), 1, aacps_huff_tabs[i][1]);
    TABLE("`ff_k_to_i_20`", "BANDS_20", "u8", 71, 1, ff_k_to_i_20[i]);
    TABLE("`ff_k_to_i_34`", "BANDS_34", "u8", 91, 1, ff_k_to_i_34[i]);
#endif
    samples("`pd_re_smooth`", "PD_RE", pd_re_smooth, 512, 1);
    samples("`pd_im_smooth`", "PD_IM", pd_im_smooth, 512, 1);
    samples("`HA`: 4 numbers for each of 8 entries, for each difference of level.", "HA", HA, 46 * 8 * 4, 1);
    samples("`HB`", "HB", HB, 46 * 8 * 4, 1);
    samples("`f20_0_8`, 8 complex numbers for each band.", "F20_0_8", f20_0_8, 8 * 16, 1);
    samples("`f34_0_12`", "F34_0_12", f34_0_12, 12 * 16, 1);
    samples("`f34_1_8`", "F34_1_8", f34_1_8, 8 * 16, 1);
    samples("`f34_2_4`", "F34_2_4", f34_2_4, 4 * 16, 1);
    samples("`Q_fract_allpass`: 3 complex numbers for each of 50 bands, for 20 and for 34 parameters.", "Q_FRACT", Q_fract_allpass, 100 * 6, 1);
    samples("`phi_fract`", "PHI_FRACT", phi_fract, 100 * 2, 1);
  }
  return 0;
}
