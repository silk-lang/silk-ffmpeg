/* Prints the sums that packages/core/bits/src/reference_test.silk compares with. The bit reader of C is chosen when a file is compiled, so this
 * one is compiled four times. BUILD is the reference build, FF the source of FFmpeg 9.1.
 *
 *   for r in "" -DLOW_FIRST -DCACHED "-DLOW_FIRST -DCACHED"; do
 *     clang -O2 -w $r -DHAVE_AV_CONFIG_H -I$BUILD -I$FF -I$FF/libavcodec -o sums tools/tables/bits_sums.c $BUILD/libavcodec/libavcodec.a \
 *       $BUILD/libavutil/libavutil.a -lm -lz -lpthread && ./sums
 *   done */
#ifdef LOW_FIRST
#define BITSTREAM_READER_LE
#define BITSTREAM_WRITER_LE
#define IS_LE 1
#else
#define IS_LE 0
#endif
#ifdef CACHED
#define CACHED_BITSTREAM_READER 1
#endif
#include <limits.h>
#include <stdio.h>
#include <string.h>
#include "libavutil/log.h"
#include "libavcodec/get_bits.h"
#include "libavcodec/golomb.h"
#include "libavcodec/put_bits.h"
#include "libavcodec/put_golomb.h"
#include "libavcodec/unary.h"
#include "libavcodec/vlc.h"
#define refill refill_range
#include "libavcodec/rangecoder.h"
#undef refill
#define main cabac_main
#include "libavcodec/tests/cabac.c"
#undef main

#if !defined(LOW_FIRST) && !defined(CACHED)
#define OPS 14
#else
#define OPS 9
#endif
static uint64_t state, sum;
static uint32_t next_random(void)
{
  state = state * 6364136223846793005u + 1442695040888963407u;
  return state >> 33;
}
static void add(uint64_t v) { sum = (sum ^ v) * 1099511628211u; }
static void start(int n) {
  state = n;
  sum = 0;
}

static void fill(uint8_t *b, int size, int round)
{
  memset(b, 0, size + 64);
  for (int i = 0; i < size; i++) {
    b[i] = next_random();
    for (int j = round % 5; j > 0; j--) b[i] &= next_random();
    if (round % 3 == 0) b[i] ^= 0xFF;
  }
}

static int some_lengths(int8_t *out)
{
  const int count = 1 + next_random() % 40, longest = 1 + next_random() % 20;
  uint64_t code = 0;
  int n = 0;
  while (n < count && code < 1ull << 32) {
    int length = 1 + next_random() % longest;
    while (code & ((1ull << (32 - length)) - 1)) length++;
    out[n++] = next_random() % 16 ? length : -length;
    code += 1ull << (32 - length);
  }
  if (next_random() % 8 == 0) {
    const int at = next_random() % n;
    out[at] = next_random() % 34;
  }
  return n;
}

static void readers(void)
{
  static const int8_t lengths[12] = { 2, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 11 };
  uint8_t b[128];
  VLC vlc = { 0 };
  ff_vlc_init_from_lengths(&vlc, 6, 12, lengths, 1, NULL, 0, 0, 0, IS_LE ? VLC_INIT_OUTPUT_LE : 0, NULL);
  start(1);
  for (int round = 0; round < 6000; round++) {
    const int size = next_random() % 40;
    GetBitContext g;
    fill(b, size, round);
    init_get_bits8(&g, b, size);
    for (int i = 0; i < 40; i++) {
      const uint32_t op = next_random() % OPS, a = next_random();
      uint64_t v = 0;
      switch (op) {
        case 0: v = get_bits(&g, 1 + a % 25);
          break;
        case 1: v = get_bits_long(&g, a % 33);
          break;
        case 2: v = (uint32_t)get_sbits(&g, 1 + a % 25);
          break;
        case 3: v = get_bits64(&g, a % 65);
          break;
        case 4: v = get_bits1(&g);
          break;
        case 5: v = get_unary(&g, a & 1, (a >> 1) % 40);
          break;
        case 6: skip_bits(&g, a % 50);
          break;
        case 7: align_get_bits(&g);
          break;
        case 8: v = (uint32_t)get_vlc2(&g, vlc.table, 6, 2);
          break;
#if !defined(LOW_FIRST) && !defined(CACHED)
        case 9: v = (uint32_t)get_ue_golomb(&g);
          break;
        case 10: v = (uint32_t)get_se_golomb(&g);
          break;
        case 11: v = get_ue_golomb_long(&g);
          break;
        case 12: v = (uint32_t)get_interleaved_se_golomb(&g);
          break;
        case 13: v = (uint32_t)get_ur_golomb_jpegls(&g, a % 32, 1 + (a >> 8) % 60, (a >> 16) % 26);
          break;
#endif
      }
      add(v);
      add((uint32_t)get_bits_count(&g));
    }
  }
  ff_vlc_free(&vlc);
  printf("readers %llu\n", (unsigned long long)sum);
}

static void tables(void)
{
  start(2);
  for (int round = 0; round < 3000; round++) {
    int8_t lengths[64];
    const int n = some_lengths(lengths), bits = 1 + next_random() % 9;
    VLC v = { 0 };
    if (ff_vlc_init_from_lengths(&v, bits, n, lengths, 1, NULL, 0, 0, 0, IS_LE ? VLC_INIT_OUTPUT_LE : 0, NULL) < 0) add(1);
    else for (int i = 0; i < v.table_size; i++) add((uint16_t)v.table[i].sym | (uint32_t)(uint16_t)v.table[i].len << 16);
    ff_vlc_free(&v);
  }
  printf("tables %llu\n", (unsigned long long)sum);
}

static void writers(void)
{
  start(3);
  for (int round = 0; round < 3000; round++) {
    uint8_t b[400] = { 0 };
    PutBitContext p;
    init_put_bits(&p, b, sizeof(b));
    for (int i = 0; i < 40; i++) {
      const uint32_t op = next_random() % (IS_LE ? 3 : 6), a = next_random(), v = next_random();
      switch (op) {
        case 0: put_bits(&p, a % 32, v & ((1u << a % 32) - 1));
          break;
        case 1: put_sbits63(&p, a % 63, -(int64_t)v);
          break;
        case 2: put_bits64(&p, 64, (uint64_t)v << 32 | a);
          break;
#ifndef LOW_FIRST
        case 3: set_ue_golomb_long(&p, v);
          break;
        case 4: set_se_golomb(&p, (int)(v % 65535) - 32767);
          break;
        case 5: set_ur_golomb_jpegls(&p, v & 1023, a % 10, 32, 16);
          break;
#endif
      }
    }
    add(put_bits_count(&p));
    flush_put_bits(&p);
    for (int i = 0; i < (int) sizeof(b); i++) add(b[i]);
  }
  printf("writers %llu\n", (unsigned long long)sum);
}

static void coders(void)
{
  static uint8_t b[20000 + 64];
  uint8_t s[32];
  RangeCoder r;
  CABACTestContext e;
  CABACContext c;
  start(4);
  ff_build_rac_states(&r, 0.05 * (1LL << 32), 128 + 64 + 32 + 16);
  ff_init_range_encoder(&r, b, 20000);
  memset(s, 128, 32);
  for (int i = 0; i < 100000; i++) {
    const uint32_t v = next_random();
    put_rac(&r, s + (v & 31), (v >> 8) % 100 < (v & 31));
  }
  const int size = ff_rac_terminate(&r, 1);
  for (int i = 0; i < size; i++) add(b[i]);
  memset(b + size, 0, 64);
  ff_init_range_decoder(&r, b, size);
  for (int i = 0; i < 110000; i++) {
    const int bit = get_rac(&r, s + (i & 31));
    add(bit | s[i & 31] << 1);
  }
  add(r.overread);
  printf("range %llu\n", (unsigned long long)sum);

  start(5);
  memset(b, 0, sizeof(b));
  init_cabac_encoder(&e, b, 20000);
  for (int i = 0; i < 32; i++) s[i] = 4 * i;
  for (int i = 0; i < 100000; i++) {
    const uint32_t v = next_random();
    if (v >> 28 == 0) put_cabac_bypass(&e, v >> 8 & 1);
    else put_cabac(&e, s + (v & 31), (v >> 8) % 100 < (v & 31));
  }
  const int bytes = put_cabac_terminate(&e, 1);
  for (int i = 0; i < bytes; i++) add(b[i]);
  ff_init_cabac_decoder(&c, b, bytes);
  for (int i = 0; i < 110000; i++) {
    const int bit = get_cabac(&c, s + (i & 31));
    add(bit | s[i & 31] << 1);
    if (i % 8 == 0) add(get_cabac_bypass(&c));
  }
  add(c.bytestream - c.bytestream_start);
  printf("cabac %llu\n", (unsigned long long)sum);
}

int main(void)
{
  av_log_set_level(AV_LOG_QUIET);
  readers();
#ifndef CACHED
  tables();
  writers();
#ifndef LOW_FIRST
  coders();
#endif
#endif
  return 0;
}
