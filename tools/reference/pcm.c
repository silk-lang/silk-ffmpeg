/* Prints the sums that packages/codecs/pcm/src/reference_test.silk compares with. Links with libavcodec of the reference build. */
#include <inttypes.h>
#include <stdio.h>
#include <stdlib.h>
#include <libavcodec/avcodec.h>
#include <libavutil/channel_layout.h>
#include <libavutil/mem.h>
#include <libavutil/samplefmt.h>
enum { CHANNELS = 3, BLOCKS = 4001 };

static uint64_t state;
static uint8_t next_byte(void)
{
  state = state * 6364136223846793005 + 1442695040888963407;
  return state >> 56;
}

static uint64_t sum_of(const uint8_t *b, size_t n, uint64_t sum)
{
  for (size_t i = 0; i < n; i++)
    sum = sum * 31 + b[i];
  return sum;
}

static void die(const char *what, const char *name)
{
  fprintf(stderr, "%s failed for %s\n", what, name);
  exit(1);
}

static uint64_t decode(const AVCodec *c)
{
  AVCodecContext *ctx = avcodec_alloc_context3(c);
  const int unit = c->id == AV_CODEC_ID_PCM_LXF ? 5 : av_get_bits_per_sample(c->id) / 8;
  AVPacket *p = av_packet_alloc();
  AVFrame *f = av_frame_alloc();
  av_channel_layout_default(&ctx->ch_layout, CHANNELS);
  ctx->sample_rate = 48000;
  ctx->bits_per_coded_sample = c->id == AV_CODEC_ID_PCM_F16LE ? 16 : c->id == AV_CODEC_ID_PCM_F24LE ? 24 : av_get_bits_per_sample(c->id);
  if (avcodec_open2(ctx, c, NULL) < 0 || av_new_packet(p, CHANNELS * unit * BLOCKS) < 0)
    die("open", c->name);
  state = c->id;
  for (int i = 0; i < p->size; i++)
    p->data[i] = next_byte();
  if (c->id == AV_CODEC_ID_PCM_F16LE || c->id == AV_CODEC_ID_PCM_F24LE)
    for (int i = 3; i < p->size; i += 4)
    p->data[i] &= 0xBF; /* below 2, so no NaN: its bits are not fixed on every machine */
  if (avcodec_send_packet(ctx, p) < 0 || avcodec_receive_frame(ctx, f) < 0)
    die("decode", c->name);
  const int planar = av_sample_fmt_is_planar(f->format);
  const size_t size = (size_t)f->nb_samples * av_get_bytes_per_sample(f->format) * (planar ? 1 : CHANNELS);
  uint64_t sum = 0;
  for (int i = 0; i < (planar ? CHANNELS : 1); i++)
    sum = sum_of(f->extended_data[i], size, sum);
  return sum;
}

static uint64_t encode(const AVCodec *c)
{
  const enum AVSampleFormat *formats;
  AVCodecContext *ctx = avcodec_alloc_context3(c);
  AVPacket *p = av_packet_alloc();
  AVFrame *f = av_frame_alloc();
  avcodec_get_supported_config(ctx, c, AV_CODEC_CONFIG_SAMPLE_FORMAT, 0, (const void **)&formats, NULL);
  av_channel_layout_default(&ctx->ch_layout, CHANNELS);
  ctx->sample_rate = 48000;
  ctx->sample_fmt = formats[0];
  if (avcodec_open2(ctx, c, NULL) < 0)
    die("open", c->name);
  av_channel_layout_default(&f->ch_layout, CHANNELS);
  f->format = formats[0];
  f->nb_samples = BLOCKS;
  if (av_frame_get_buffer(f, 0) < 0)
    die("frame", c->name);
  const int planar = av_sample_fmt_is_planar(f->format);
  state = c->id;
  for (int i = 0; i < (planar ? CHANNELS : 1); i++)
    for (int j = 0; j < BLOCKS * av_get_bytes_per_sample(f->format) * (planar ? 1 : CHANNELS); j++)
    f->extended_data[i][j] = next_byte();
  if (avcodec_send_frame(ctx, f) < 0 || avcodec_receive_packet(ctx, p) < 0)
    die("encode", c->name);
  return sum_of(p->data, p->size, 0);
}

int main(void)
{
  for (unsigned id = AV_CODEC_ID_PCM_S16LE; id < AV_CODEC_ID_ADPCM_IMA_QT; id++) {
    if (id == AV_CODEC_ID_PCM_BLURAY || id == AV_CODEC_ID_PCM_DVD ||
      id == AV_CODEC_ID_PCM_DVDA || id == AV_CODEC_ID_S302M)
      continue; /* not in pcm.c */
    const AVCodec *d = avcodec_find_decoder(id), *e = avcodec_find_encoder(id);
    if (d)
      printf("  { %u, %" PRIu64 "u64, %" PRIu64 "u64 },\n", id, decode(d), e ? encode(e) : 0);
  }
  return 0;
}
