/* Prints the tables of the MPEG audio codecs as Silk. See tools/tables/run.sh. This file is compiled once with FIXED 0 and once with 1, and the
   second program prints what the first one leaves out. */
#include <inttypes.h>
#include <stdio.h>
#include <string.h>
#if FIXED
#include "libavcodec/mpegaudiodec_fixed.c"
#define TYPE "i32"
#define SUFFIX "_FIXED"
#else
#include "libavcodec/mpegaudiodec_float.c"
#include "libavcodec/mpegaudiodec_common.c"
#define TYPE "f32"
#define SUFFIX ""
#endif
static void sample(INTFLOAT v)
{
#if FIXED
  printf("%d, ", v);
#else
  char s[40];
  snprintf(s, sizeof(s), "%.9g", v);
  printf(strpbrk(s, ".e") ? "%s, " : "%s.0, ", s);
#endif
}
/* A table of `n` rows with `m` samples each. The numbers of one row have a distance of `step` in memory. */
static void samples(const char *doc, const char *name, const INTFLOAT *p, int n, int m, int step)
{
  printf("/// %s\npub const %s" SUFFIX ": [%d][%d]" TYPE " = { ", doc, name, n, m);
  for (int i = 0; i < n; i++) {
    printf("{ ");
    for (int j = 0; j < m; j++) sample(p[i * step + j]);
    printf("}, ");
  }
  printf("}\n\n");
}
#define TABLE(doc, name, type, n, value) do { \
        printf("/// %s\npub const " name ": [%d]" type " = { ", doc, (int)(n)); \
        for (int i = 0; i < (int)(n); i++) printf("%lld, ", (long long)(value)); \
        printf("}\n\n"); \
    } while (0)
#define ROWS(doc, name, type, n, m, value) do { \
        printf("/// %s\npub const " name ": [%d][%d]" type " = { ", doc, (int)(n), (int)(m)); \
        for (int i = 0; i < (int)(n); i++) { \
            printf("{ "); \
            for (int j = 0; j < (int)(m); j++) printf("%lld, ", (long long)(value)); \
            printf("}, "); \
        } \
        printf("}\n\n"); \
    } while (0)
int main(void)
{
  static MPADecodeContext s;
  static AVCodecContext c;
  c.codec_id = AV_CODEC_ID_MP3;
  decode_ctx_init(&c, &s);
#if !FIXED
  TABLE("`mpa_hufflens`", "HUFFMAN_LENGTHS", "u8", FF_ARRAY_ELEMS(mpa_hufflens), mpa_hufflens[i]);
  TABLE("`mpa_huffsymbols`", "HUFFMAN_SYMBOLS", "u8", FF_ARRAY_ELEMS(mpa_huffsymbols), mpa_huffsymbols[i]);
  TABLE("`mpa_huff_sizes_minus_one`", "HUFFMAN_LAST", "u8", 15, mpa_huff_sizes_minus_one[i]);
  ROWS("`ff_mpa_huff_data`: a table of codes, 0 for none, and the bits behind a large value.", "BIG_TABLES", "u8", 32, 2, ff_mpa_huff_data[i][j]);
  ROWS("`mpa_quad_codes`", "QUAD_CODES", "u8", 2, 16, mpa_quad_codes[i][j]);
  ROWS("`mpa_quad_bits`", "QUAD_BITS", "u8", 2, 16, mpa_quad_bits[i][j]);
  ROWS("`ff_band_size_long`", "LONG_BANDS", "u8", 9, 22, ff_band_size_long[i][j]);
  ROWS("`ff_band_size_short`", "SHORT_BANDS", "u8", 9, 13, ff_band_size_short[i][j]);
  TABLE("The second row of `ff_mpa_pretab`.", "PRETAB", "u8", 22, ff_mpa_pretab[1][i]);
  ROWS("`ff_slen_table`", "FACTOR_BITS", "u8", 2, 16, ff_slen_table[i][j]);
  ROWS("`ff_lsf_nsf_table`, three rows of the second index for each of the first.", "LOW_RATE_FACTORS", "u8", 18, 4, ff_lsf_nsf_table[i / 3][i % 3][j]);
  TABLE("`ff_mpa_enwindow`", "WINDOW", "i32", 257, ff_mpa_enwindow[i]);
  TABLE("`ff_mpa_sblimit_table`", "SUBBAND_LIMITS", "u8", 5, ff_mpa_sblimit_table[i]);
  TABLE("`ff_mpa_quant_steps`", "QUANT_STEPS", "i32", 17, ff_mpa_quant_steps[i]);
  TABLE("`ff_mpa_quant_bits`: negative for three values in one code.", "QUANT_BITS", "i8", 17, ff_mpa_quant_bits[i]);
  TABLE("`alloc_table_1`", "ALLOC_1", "u8", 11 * 16 + 12 * 8 + 7 * 4, ff_mpa_alloc_tables[0][i]);
  TABLE("`alloc_table_3`", "ALLOC_3", "u8", 2 * 16 + 10 * 8, ff_mpa_alloc_tables[2][i]);
  TABLE("`alloc_table_4`", "ALLOC_4", "u8", 4 * 16 + 7 * 8 + 19 * 4, ff_mpa_alloc_tables[4][i]);
#endif
  samples("`ff_mdct_win`. The halves of a row are for the halves of a window.", "MDCT_WINDOWS", RENAME(ff_mdct_win)[0], 8, MDCT_BUF_SIZE, MDCT_BUF_SIZE);
  samples("`is_table`", "INTENSITY", is_table[0], 2, 16, 16);
  samples("`is_table_lsf`, two rows for each half.", "INTENSITY_LOW_RATE", is_table_lsf[0][0], 4, 16, 16);
#if FIXED
  samples("`csa_table`", "ANTIALIAS", csa_table[0], 8, 4, 4);
#else
  samples("The part of `csa_table` that floats need.", "ANTIALIAS", csa_table[0], 8, 2, 4);
#endif
  ROWS("`scale_factor_mult`", "FACTOR_SCALES" SUFFIX, "i32", 15, 3, scale_factor_mult[i][j]);
#if !FIXED
  ROWS("`scale_factor_mult2`", "GROUP_SCALES", "i32", 3, 3, scale_factor_mult2[i][j]);
#endif
  return 0;
}
