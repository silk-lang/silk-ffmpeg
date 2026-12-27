/* Prints the numbers that the test of packages/core/tx compares with. Links with libavutil of the reference build. */
#include <inttypes.h>
#include <stdio.h>
#include <libavutil/log.h>
#include <libavutil/mem.h>
#include <libavutil/tx.h>
static uint64_t state = 1;
static int count;

static uint64_t transform(uint64_t sum, int fixed, int kind, int inverse, int len, unsigned flags)
{
  static const enum AVTXType types[2][6] = {
    {
      AV_TX_FLOAT_FFT, AV_TX_FLOAT_MDCT, AV_TX_FLOAT_RDFT, AV_TX_FLOAT_DCT, AV_TX_FLOAT_DCT_I, AV_TX_FLOAT_DST_I
    },
    {
      AV_TX_INT32_FFT, AV_TX_INT32_MDCT, AV_TX_INT32_RDFT, AV_TX_INT32_DCT, AV_TX_INT32_DCT_I, AV_TX_INT32_DST_I
    },
  };
  const float scale = 0.7f;
  AVTXContext *c = NULL;
  av_tx_fn run;
  /* C reads and writes behind its tables for an MDCT of an odd length. */
  if ((kind == 1 && len & 1) || av_tx_init(&c, &run, types[fixed][kind], inverse, len, &scale, flags) < 0)
    return sum * 31 + 1;
  const int isLong = kind == 0 || (kind == 1 && inverse && flags & AV_TX_FULL_IMDCT) || (kind >= 3 && inverse);
  const int results = kind == 2 && flags & (AV_TX_REAL_TO_REAL | AV_TX_REAL_TO_IMAGINARY) ? len / 2 - 1 : isLong ? 2 * len : len;
  uint32_t *in = av_malloc_array(4 * len + 16, 4);
  uint32_t *out = flags & AV_TX_INPLACE ? in : av_calloc(4 * len + 16, 4);
  for (int i = 0; i < 4 * len + 16; i++) {
    state ^= state >> 12;
    state ^= state << 25;
    state ^= state >> 27;
    const int32_t r = (int32_t)((state * 0x2545F4914F6CDD1D) >> 32) >> 4;
    if (fixed)
      ((int32_t *)in)[i] = r;
    else
      ((float *)in)[i] = r / 268435456.0f;
  }
  run (c, out, in, kind == 0 ? 8 : 4);
  for (int i = 0; i < results; i++)
    sum = sum * 31 + out[i];
  if (out != in)
    av_free(out);
  av_free(in);
  av_tx_uninit(&c);
  count++;
  return sum;
}

int main(void)
{
  static const int longer[8] = { 96, 120, 128, 240, 480, 1024, 1920, 2310 };
  static const unsigned flags[5] = { 0, AV_TX_INPLACE, AV_TX_FULL_IMDCT, AV_TX_REAL_TO_REAL, AV_TX_REAL_TO_IMAGINARY };
  av_log_set_level(AV_LOG_QUIET);
  for (int fixed = 0; fixed < 2; fixed++) {
    uint64_t sum = 0;
    for (int i = 1; i < 72; i++)
    /* The last two kinds do an FFT of about the double length, which often has a large prime factor and takes long. */
      for (int kind = 0; kind < (i < 69 ? 6 : 4); kind++)
      for (int inverse = 0; inverse < 2; inverse++)
      for (int f = 0; f < 5; f++)
      sum = transform(sum, fixed, kind, inverse, i < 64 ? i : longer[i - 64], flags[f]);
    printf("%s 0x%016" PRIX64 ", %d transforms\n", fixed ? "int32" : "float", sum, count);
  }
  return 0;
}
