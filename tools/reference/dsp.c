/* Prints the sums that packages/core/dsp/src/reference_test.silk compares with. Links with libavcodec of a build of FFmpeg without
 * assembler, and includes its private headers. */
#include <inttypes.h>
#include <stdio.h>
#include <string.h>
#include "config.h"
#include "libavcodec/avcodec.h"
#include "libavcodec/audiodsp.h"
#include "libavcodec/celp_filters.h"
#include "libavcodec/dirac_dwt.h"
#include "libavcodec/fdctdsp.h"
#include "libavcodec/flacdsp.h"
#include "libavcodec/h263dsp.h"
#include "libavcodec/h264chroma.h"
#include "libavcodec/h264qpel.h"
#include "libavcodec/hpeldsp.h"
#include "libavcodec/idctdsp.h"
#include "libavcodec/lossless_videodsp.h"
#include "libavcodec/lossless_videoencdsp.h"
#include "libavcodec/me_cmp.h"
#include "libavcodec/qpeldsp.h"
#include "libavcodec/tpeldsp.h"
enum { SIZE = 16384, STRIDE = 96, FROM = 96 * 60 + 30, ROUNDS = 6 };
static uint64_t state, sum;
static _Alignas(32) uint8_t a[SIZE], b[SIZE];
static _Alignas(32) int16_t block[64];

static uint32_t next(void)
{
  state = state * 6364136223846793005 + 1442695040888963407;
  return state >> 33;
}

static void add(const void *p, int n)
{
  const uint8_t *q = p;
  for (int i = 0; i < n; i++) sum = (sum ^ q[i]) * 1099511628211;
}

/* Random bytes, and in every third round only the smallest and the largest. `mask` cuts elements of 16 bits. */
static void fill(int round, int mask)
{
  for (int i = 0; i < SIZE; i++) {
    a[i] = round % 3 == 2 ? (next() & 1) * 255 : next();
    b[i] = round % 3 == 2 ? (next() & 1) * 255 : next();
  }
  if (mask)
    for (int i = 0; i < SIZE / 2; i++) {
    ((uint16_t *)a)[i] &= mask;
    ((uint16_t *)b)[i] &= mask;
  }
}

static int at(void) { return FROM + next() % 32; }

static void begin(int seed) {
  state = seed;
  sum = 0;
}

static void end(const char *name) { printf("%s 0x%016" PRIX64 "\n", name, sum); }

static void prediction(void)
{
  HpelDSPContext h;
  QpelDSPContext q;
  TpelDSPContext t;
  H264ChromaContext c;
  H264QpelContext p;
  ff_hpeldsp_init(&h, 0);
  ff_qpeldsp_init(&q);
  ff_tpeldsp_init(&t);
  begin(1);
  for (int r = 0; r < ROUNDS; r++) {
    fill(r, 0);
    ff_h264chroma_init(&c, 8);
    ff_h264qpel_init(&p, 8);
#define TWO(f, x, y, ...) { int to = at(), from = at(); f.put_##x y(a + to, b + from, STRIDE, ##__VA_ARGS__); to = at(), from = at(); f.avg_##x y(a + to, b + from, STRIDE, ##__VA_ARGS__); }
    for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) TWO(h, pixels_tab, [i][j], 16)
      for (int i = 0; i < 2; i++) for (int j = 0; j < 16; j++) TWO(q, qpel_pixels_tab, [i][j])
      for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) TWO(t, tpel_pixels_tab, [j + 4 * i], 16, 9)
      for (int i = 0; i < 3; i++) for (int j = 0; j < 8; j++) TWO(c, h264_chroma_pixels_tab, [i], 8, j, r)
      for (int i = 0; i < 3; i++) for (int j = 0; j < 16; j++) TWO(p, h264_qpel_pixels_tab, [i][j])
      add(a, SIZE);
    fill(r, 1023);
    ff_h264chroma_init(&c, 10);
    ff_h264qpel_init(&p, 10);
#undef TWO
#define TWO(f, x, y, ...) { int to = at() / 2 * 2, from = at() / 2 * 2; f.put_##x y(a + to, b + from, STRIDE, ##__VA_ARGS__); to = at() / 2 * 2, from = at() / 2 * 2; f.avg_##x y(a + to, b + from, STRIDE, ##__VA_ARGS__); }
    for (int i = 0; i < 3; i++) for (int j = 0; j < 8; j++) TWO(c, h264_chroma_pixels_tab, [i], 8, j, r)
      for (int i = 0; i < 3; i++) for (int j = 0; j < 16; j++) TWO(p, h264_qpel_pixels_tab, [i][j])
      add(a, SIZE);
  }
  end("prediction");
}

static void lossless(void)
{
  LLVidDSPContext d;
  LLVidEncDSPContext e;
  H263DSPContext h;
  ff_llviddsp_init(&d);
  ff_llvidencdsp_init(&e);
  ff_h263dsp_init(&h);
  begin(2);
  for (int r = 0; r < ROUNDS; r++) {
    fill(r, 0);
    for (int n = 1; n < 100; n += 7) {
      int left = next() & 255, top = next() & 255;
      d.add_bytes(a + 100, b + 200, n);
      d.add_median_pred(a + 300, b + 400, b + 601, n, &left, &top);
      left = d.add_left_pred(a + 800, b + 1000, n, left);
      d.add_gradient_pred(a + 2000, 500, n);
      e.diff_bytes(a + 3000, b + 3100, b + 3201, n);
      e.sub_median_pred(a + 4000, b + 4100, b + 4201, n, &left, &top);
      e.sub_left_predict(a + 5000, b + 5000, STRIDE, n, 5);
      add(&left, 4);
      add(&top, 4);
    }
    for (int q = 1; q < 32; q++) {
      h.h263_h_loop_filter(a + at(), STRIDE, q);
      h.h263_v_loop_filter(a + at(), STRIDE, q);
    }
    add(a, SIZE);
  }
  end("lossless");
}

/* Coefficients of 12 bits, few in the first rounds. */
static void coefficients(int round)
{
  memset(block, 0, sizeof(block));
  for (int n = 1 + round * 5; n--;) {
    int i = next() & 63;
    block[i] = (int)(next() % 4096) - 2048;
  }
}

static void transforms(void)
{
  static const int inverse[] = { FF_IDCT_AUTO, FF_IDCT_INT, FF_IDCT_XVID, FF_IDCT_FAAN }, forward[] = { FF_DCT_AUTO, FF_DCT_FASTINT, FF_DCT_FAAN };
  AVCodecContext *c = avcodec_alloc_context3(0);
  begin(3);
  for (int r = 0; r < 16; r++) {
    fill(r, 0);
    for (int i = 0; i < 9; i++) {
      IDCTDSPContext d;
      c->idct_algo = i < 4 ? inverse[i] : FF_IDCT_AUTO;
      c->lowres = i > 3 && i < 7 ? i - 3 : 0;
      c->bits_per_raw_sample = i == 7 ? 10 : i == 8 ? 12 : 8;
      ff_idctdsp_init(&d, c);
      coefficients(r);
      d.idct_put(a + at() / 2 * 2, STRIDE, block);
      coefficients(r);
      d.idct_add(a + at() / 2 * 2, STRIDE, block);
      coefficients(r);
      if (c->lowres == 0) {
        d.idct(block);
        add(block, 128);
      }
    }
    add(a, SIZE);
    for (int i = 0; i < 4; i++) {
      FDCTDSPContext d;
      c->dct_algo = i < 3 ? forward[i] : FF_DCT_AUTO;
      c->bits_per_raw_sample = i == 3 ? 10 : 8;
      ff_fdctdsp_init(&d, c);
      for (int k = 0; k < 64; k++) block[k] = (int)(next() % 511) - 255;
      d.fdct(block);
      add(block, 128);
      for (int k = 0; k < 64; k++) block[k] = (int)(next() % 511) - 255;
      d.fdct248(block);
      add(block, 128);
    }
  }
  end("transforms");
}

static void comparisons(void)
{
  AVCodecContext *c = avcodec_alloc_context3(0);
  MECmpContext d;
  ff_me_cmp_init(&d, c);
  begin(4);
  for (int r = 0; r < ROUNDS * 2; r++) {
    fill(r, 0);
#define ONE(f) { const int x = at(), y = at(), v = f(0, a + x, b + y, STRIDE, i ? 8 : 16); add(&v, 4); }
    for (int i = 0; i < 2; i++) {
      ONE(d.sad[i]) ONE(d.sse[i]) ONE(d.hadamard8_diff[i]) ONE(d.hadamard8_diff[4 + i]) ONE(d.vsad[i]) ONE(d.vsad[4 + i]) ONE(d.vsse[i]) ONE(d.vsse[4 + i])
      ONE(d.nsse[i]) ONE(d.median_sad[i])
      for (int k = 0; k < 4; k++) ONE(d.pix_abs[i][k])
    }
  }
  end("comparisons");
}

static void wavelets(void)
{
  static const int kinds[] = {
    DWT_DIRAC_DD9_7, DWT_DIRAC_LEGALL5_3, DWT_DIRAC_DD13_7, DWT_DIRAC_HAAR0, DWT_DIRAC_HAAR1, DWT_DIRAC_FIDELITY, DWT_DIRAC_DAUB9_7
  };
  begin(5);
  for (int bits = 8; bits <= 10; bits += 2)
    for (int k = 0; k < 7; k++) {
    const int size = bits == 8 ? 2 : 4;
    DWTContext d = { 0 };
    DWTPlane p = { .width = 48, .height = 40, .stride = 50 * size, .buf = a + 32 * size, .tmp = b };
    memset(a, 0, SIZE);
    for (int i = 0; i < 2000; i++) {
      const int v = (int)(next() % 4096) - 2048;
      if (size == 2) ((int16_t *)a)[32 + i] = v;
      else ((int32_t *)a)[32 + i] = v;
    }
    ff_spatial_idwt_init(&d, &p, kinds[k], 3, bits);
    for (int y = 0; y <= 40; y += 8) ff_spatial_idwt_slice2(&d, y);
    add(a, 2100 * size);
  }
  end("wavelets");
}

static void audio(void)
{
  FLACDSPContext f;
  CELPFContext c;
  AudioDSPContext d;
  _Alignas(32) static int32_t x[256], y[256], z[2][256];
  static float s[256], t[256], k[16];
  uint8_t *out[1] = { (uint8_t *)z };
  int32_t *in[2] = { x, y };
  ff_celp_filter_init(&c);
  ff_audiodsp_init(&d);
  begin(6);
  for (int order = 1; order <= 32; order++) {
    int q[32], v;
    ff_flacdsp_init(&f, AV_SAMPLE_FMT_S32, 2);
    for (int i = 0; i < 256; i++) {
      x[i] = (int)(next() % 65536) - 32768;
      y[i] = (int)(next() % 65536) - 32768;
    }
    for (int i = 0; i < 32; i++) q[i] = (int)(next() % 4096) - 2048;
    f.lpc16(x, q, order, 11, 200 + order);
    f.lpc32(y, q, order, 12, 256 - order);
    add(x, 1024);
    add(y, 1024);
    for (int i = 0; i < 4; i++) {
      f.decorrelate[i](out, in, 2, 250, order % 16);
      add(z, 2000);
    }
    v = d.scalarproduct_int16((int16_t *)x, (int16_t *)y, 8 * order);
    add(&v, 4);
    for (int i = 0; i < 256; i++) {
      s[i] = (int)(next() % 65536) - 32768;
      t[i] = 0;
    }
    for (int i = 0; i < 16; i++) k[i] = ((int)(next() % 65536) - 32768) / 131072.0f;
    c.celp_lp_synthesis_filterf(t + 16, k, s, 100 + order, 4 + order % 7 * 2);
    add(t, 1024);
  }
  end("audio");
}

int main(void) {
  prediction();
  lossless();
  transforms();
  comparisons();
  wavelets();
  audio();
  return 0;
}
