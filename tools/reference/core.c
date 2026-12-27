/* Prints the numbers that the tests of packages/core/base compare with. Links with libavutil of the reference build. */
#include <inttypes.h>
#include <limits.h>
#include <stdio.h>
#include <libavutil/imgutils.h>
#include <libavutil/mathematics.h>
#include <libavutil/pixdesc.h>
#include <libavutil/rational.h>
static uint64_t state = 1;
static uint64_t next_random(void)
{
  uint64_t x = state;
  x ^= x >> 12;
  x ^= x << 25;
  x ^= x >> 27;
  state = x;
  return x * 0x2545F4914F6CDD1D;
}

static uint64_t math(void)
{
  const enum AVRounding units[4] = { AV_ROUND_ZERO, AV_ROUND_DOWN, AV_ROUND_UP, AV_ROUND_NEAR_INF };
  uint64_t sum = 0;
  for (unsigned i = 0; i < 200000; i++) {
    /* One number for each statement: the order inside of an expression is not fixed in C. */
    uint64_t r = next_random(), s = next_random() & 63;
    const int64_t a = (int64_t)r >> s;
    r = next_random(), s = next_random() & 63;
    const int64_t b = (int64_t)(r >> 1) >> s;
    r = next_random(), s = next_random() & 63;
    const int64_t c = (int64_t)((uint64_t)((int64_t)(r >> 1) >> s) + 1);
    sum = sum * 31 + (uint64_t)av_rescale_rnd(a, b, c, units[i & 3]);
    sum = sum * 31 + (uint64_t)av_gcd(b, c);
    const int64_t max = 1 + ((int64_t)next_random() & (i % 3 == 0 ? 255 : 0x7FFFFFFE));
    int num, den;
    const int exact = av_reduce(&num, &den, a >> 1, c, max);
    sum = sum * 31 + (uint64_t)((int64_t)num * 4 + den) + exact;
    const AVRational from = { 1 + (int)(b & 0xFFFF), 1 + (int)(c & 0xFFFFF) }, to = { 1 + (int)(a & 7), 90000 };
    sum = sum * 31 + (uint64_t)(int64_t)av_compare_ts(a >> 8, from, (a >> 8) + (b & 3), to);
  }
  return sum;
}

static uint64_t images(void)
{
  uint64_t sum = 0;
  for (int format = 0; format < 270; format++)
    for (int width = 1; width < 70; width += 3)
    for (int height = 1; height < 9; height++) {
    int lines[4];
    size_t sizes[4];
    ptrdiff_t strides[4];
    if (av_image_fill_linesizes(lines, format, width) < 0)
      continue;
    for (int i = 0; i < 4; i++)
      strides[i] = lines[i];
    av_image_fill_plane_sizes(sizes, format, height, strides);
    for (int i = 0; i < 4; i++)
      sum = (sum * 31 + lines[i]) * 31 + sizes[i];
  }
  return sum;
}

int main(void)
{
  printf("math   %" PRIu64 "\nimages %" PRIu64 "\n", math(), images());
  return 0;
}
