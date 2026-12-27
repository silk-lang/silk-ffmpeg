/* Prints the numbers that the tests of packages/core/base compare with. Links with libavutil of the reference build. */
#include <inttypes.h>
#include <limits.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <libavcodec/defs.h>
#include <libavutil/ambient_viewing_environment.h>
#include <libavutil/dovi_meta.h>
#include <libavutil/downmix_info.h>
#include <libavutil/gain_map.h>
#include <libavutil/imgutils.h>
#include <libavutil/mastering_display_metadata.h>
#include <libavutil/mathematics.h>
#include <libavutil/pixdesc.h>
#include <libavutil/rational.h>
#include <libavutil/replaygain.h>
#include <libavutil/stereo3d.h>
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

static uint64_t mathematics(void)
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

/* Texts of numbers with up to 30 digits and all exponents, through strtod. */
static uint64_t numbers(void)
{
  uint64_t sum = 0;
  state = 1;
  for (int i = 0; i < 20000; i++) {
    char text[48], *end;
    int n = 0;
    const int digits = 1 + next_random() % 30, point = next_random() % 32;
    for (int k = 0; k < digits; k++) {
      if (k == point)
        text[n++] = '.';
      text[n++] = '0' + next_random() % 10;
    }
    sprintf(text + n, "e%+04d", (int)(next_random() % 700) - 350);
    const double v = strtod(text, &end);
    uint64_t bits;
    memcpy(&bits, &v, 8);
    sum = sum * 31 + bits + (end - text);
  }
  return sum;
}

static uint64_t mixed(uint64_t sum, const void *p, size_t size)
{
  sum = sum * 31 + size;
  for (size_t i = 0; i < size; i++)
    sum = sum * 31 + ((const uint8_t *)p)[i];
  return sum;
}

/* The bytes of structs that are side data. */
static uint64_t structs(void)
{
  const AVRational q = { 3, 50000 };
  AVMasteringDisplayMetadata m;
  AVContentLightMetadata light = { 1000, 400 };
  AVReplayGain gain = { -5, 100000, 7, 9 };
  AVCPBProperties cpb = { 1, 2, 3, 4, UINT64_MAX };
  AVDownmixInfo mix;
  AVStereo3D *stereo = av_stereo3d_alloc();
  memset(&m, 0, sizeof(m));
  memset(&mix, 0, sizeof(mix));
  for (int i = 0; i < 6; i++)
    m.display_primaries[i / 2][i % 2] = q;
  m.display_primaries[0][1] = (AVRational){ 7, 11 };
  m.display_primaries[2][0] = (AVRational){ -1, 2 };
  m.white_point[0] = q;
  m.white_point[1] = (AVRational){ 5, 6 };
  m.min_luminance = (AVRational){ 1, 10000 };
  m.max_luminance = (AVRational){ 1000, 1 };
  m.has_primaries = m.has_luminance = 1;
  stereo->type = AV_STEREO3D_TOPBOTTOM;
  stereo->flags = 1;
  stereo->baseline = 65000;
  mix.preferred_downmix_type = 2;
  mix.center_mix_level = 0.5;
  mix.center_mix_level_ltrt = 0.25;
  mix.surround_mix_level = 0.7;
  mix.surround_mix_level_ltrt = 1;
  mix.lfe_mix_level = 0.1;
  uint64_t sum = mixed(0, &m, sizeof(m));
  sum = mixed(sum, &light, sizeof(light));
  sum = mixed(sum, stereo, sizeof(*stereo));
  sum = mixed(sum, &gain, sizeof(gain));
  sum = mixed(sum, &cpb, sizeof(cpb));
  sum = mixed(sum, &mix, sizeof(mix));
  const AVAmbientViewingEnvironment ambient = { { 314, 10 }, q, { 15635, 50000 } };
  sum = mixed(sum, &ambient, sizeof(ambient));
  const AVDOVIDecoderConfigurationRecord dovi = { 1, 0, 8, 6, 1, 0, 1, 4, 3 };
  sum = mixed(sum, &dovi, sizeof(dovi));
  AVGainMapParams map;
  memset(&map, 0, sizeof(map));
  map.version = 1;
  map.use_base_color_space = 1;
  map.alternate_hdr_headroom = q;
  map.channels[2].alternate_offset = (AVRational){ -1, 64 };
  map.nb_channels = 3;
  sum = mixed(sum, &map, sizeof(map));
  return sum;
}

// What is lost between pixel formats, and which of two is better, as in packages/core/base/src/pixel_choice.silk.
static uint64_t choices(void)
{
  uint64_t sum = 0;
  for (int to = 0; to < 270; to++)
    for (int from = 0; from < 270; from++)
    for (int k = 0; k < 2; k++) {
    int loss = av_get_pix_fmt_loss(to, from, k);
    sum = sum * 31 + (loss < 0 ? 4095 : loss);
    sum = sum * 31 + av_find_best_pix_fmt_of_2(to, (to * 7 + from) % 270, from, k, NULL);
  }
  return sum;
}

static uint64_t bits_of(double x)
{
  uint64_t n;
  memcpy(&n, &x, 8);
  return n;
}

/* sinf and cosf are those of a processor without FMA: set GLIBC_TUNABLES=glibc.cpu.hwcaps=-FMA,-AVX2,-FMA4,-AVX. */
static uint64_t functions(void)
{
  uint64_t sum = 0;
  for (uint64_t i = 0; i < 1u << 16; i++) {
    uint32_t n = (uint32_t)(i * 65521);
    float x;
    memcpy(&x, &n, 4);
    if (x != x || fabsf(x) > 1e30f) continue;
    const double y = (double)x * (1 + x / 3e30);
    sum = sum * 31 + bits_of(sinf(x));
    sum = sum * 31 + bits_of(cosf(x));
    sum = sum * 31 + bits_of(cbrtf(x));
    sum = sum * 31 + bits_of(cbrt(y));
    sum = sum * 31 + bits_of(atan2f(x, 3 - fabsf(x)));
    if (x <= 0) continue;
    sum = sum * 31 + bits_of(log10f(x));
    sum = sum * 31 + bits_of(log10(y));
  }
  return sum;
}

int main(void)
{
  printf("math    %" PRIu64 "\n", mathematics());
  printf("functions %" PRIu64 "\n", functions());
  printf("images  %" PRIu64 "\n", images());
  printf("numbers %" PRIu64 "\n", numbers());
  printf("structs %" PRIu64 "\n", structs());
  printf("choices %" PRIu64 "\n", choices());
  return 0;
}
