/* Prints the sums that packages/core/resample/src/reference_test.silk compares with. Links with libswresample of the reference build. */
#include <inttypes.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <libavutil/channel_layout.h>
#include <libavutil/samplefmt.h>
#include <libswresample/swresample.h>
enum { CHANNELS = 3, SAMPLES = 5003 };
static const enum AVSampleFormat formats[] = {
  AV_SAMPLE_FMT_U8, AV_SAMPLE_FMT_S16, AV_SAMPLE_FMT_S32, AV_SAMPLE_FMT_FLT, AV_SAMPLE_FMT_DBL, AV_SAMPLE_FMT_S64,
  AV_SAMPLE_FMT_U8P, AV_SAMPLE_FMT_S16P, AV_SAMPLE_FMT_S32P, AV_SAMPLE_FMT_FLTP, AV_SAMPLE_FMT_DBLP, AV_SAMPLE_FMT_S64P,
};

static uint64_t state;
static uint32_t next_random(void)
{
  state = state * 6364136223846793005 + 1442695040888963407;
  return state >> 32;
}

int main(void)
{
  const AVChannelLayout layout = AV_CHANNEL_LAYOUT_2POINT1;
  for (int i = 0; i < 12; i++) {
    printf("  {");
    for (int o = 0; o < 12; o++) {
      uint8_t *in[CHANNELS] = { 0 }, *out[CHANNELS] = { 0 };
      const int size = av_get_bytes_per_sample(formats[i]);
      const int in_planar = av_sample_fmt_is_planar(formats[i]), out_planar = av_sample_fmt_is_planar(formats[o]);
      struct SwrContext *s = NULL;
      uint64_t sum = 0;
      av_samples_alloc(in, NULL, CHANNELS, SAMPLES, formats[i], 0);
      av_samples_alloc(out, NULL, CHANNELS, SAMPLES, formats[o], 0);
      state = i + 1;
      for (int p = 0; p < (in_planar ? CHANNELS : 1); p++)
        for (int k = 0; k < SAMPLES * (in_planar ? 1 : CHANNELS); k++) {
        const uint32_t r = next_random();
        if (av_get_packed_sample_fmt(formats[i]) == AV_SAMPLE_FMT_FLT) {
          /* -1.25 to 1.25, in steps that often lie in the middle between two values of S16 */
          const float v = ((int)(r % 163841) - 81920) / 65536.0f;
          memcpy(in[p] + 4 * k, &v, 4);
        } else if (av_get_packed_sample_fmt(formats[i]) == AV_SAMPLE_FMT_DBL) {
          const double v = ((int)(r % 163841) - 81920) / 65536.0;
          memcpy(in[p] + 8 * k, &v, 8);
        } else
          for (int b = 0; b < size; b++)
          in[p][k * size + b] = r >> (8 * (b & 3));
      }
      if (swr_alloc_set_opts2(&s, &layout, formats[o], 48000, &layout, formats[i], 48000, 0, NULL) < 0 || swr_init(s) < 0 ||
        swr_convert(s, out, SAMPLES, (const uint8_t **)in, SAMPLES) != SAMPLES)
        return 1;
      for (int p = 0; p < (out_planar ? CHANNELS : 1); p++)
        for (int b = 0; b < SAMPLES * (out_planar ? 1 : CHANNELS) * av_get_bytes_per_sample(formats[o]); b++)
        sum = sum * 31 + out[p][b];
      printf(" %" PRIu64 "u64,", sum);
      swr_free(&s);
    }
    printf(" },\n");
  }
  return 0;
}
