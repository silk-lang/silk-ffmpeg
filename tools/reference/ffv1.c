// The sums of packages/codecs/ffv1/src/reference_test.silk: extradata and packets of FFmpeg's encoder for made up pictures.
//   cc -I$BUILD -I$SOURCE tools/reference/ffv1.c -L$BUILD/libavcodec -L$BUILD/libavutil -L$BUILD/libswresample -lavcodec -lswresample -lavutil -lm -lpthread -lz
#include <libavcodec/avcodec.h>
#include <libavutil/imgutils.h>
#include <libavutil/opt.h>
#include <libavutil/pixdesc.h>
#include <inttypes.h>
#include <stdio.h>
typedef struct {
  const char *format;
  int width, height, level, coder, context, slices, isNoise;
}
Case;
static const Case cases[] = {
  { "yuv420p", 35, 17, 0, 0, 0, 1, 0 }, { "yuv411p", 64, 20, 1, -2, 1, 1, 0 }, { "yuv420p", 64, 40, 3, 0, 0, 4, 0 },
  { "yuva422p10le", 60, 36, 3, 2, 1, 6, 0 }, { "gray", 33, 31, 4, 0, 2, 1, 0 }, { "ya8", 40, 24, 3, 2, 0, 4, 0 },
  { "bgra", 37, 25, 3, 0, 0, 4, 0 }, { "bgr0", 48, 32, 4, 0, 1, 4, 0 }, { "gbrp12le", 40, 30, 3, 2, 0, 1, 0 },
  { "rgb48le", 40, 30, 4, 2, 1, 4, 0 }, { "gbrpf16le", 40, 30, 4, 0, 0, 1, 0 }, { "gbrpf32le", 40, 30, 4, 2, 0, 4, 0 },
  { "bayer_rggb16le", 40, 30, 4, 0, 1, 4, 0 }, { "gray16le", 300, 40, 4, 2, 0, 1, 1 },
};

static uint64_t state = 1, sum;
static uint32_t next(void) {
  state = state * 6364136223846793005 + 1442695040888963407;
  return state >> 40;
}
static void add(const uint8_t *b, int n) {
  for (int i = 0; i < n; i++) sum = sum * 31 + b[i];
}

static void fill(AVFrame *f, const AVPixFmtDescriptor *d, int number, int isNoise) {
  int depth = d->comp[0].depth, isFloat = !!(d->flags & AV_PIX_FMT_FLAG_FLOAT);
  for (int p = 0; p < 4 && f->data[p]; p++) {
    int isChroma = (p == 1 || p == 2) && d->nb_components >= 3;
    int rows = isChroma ? AV_CEIL_RSHIFT(f->height, d->log2_chroma_h) : f->height;
    int n = av_image_get_linesize(f->format, f->width, p) / (depth > 16 ? 4 : depth > 8 ? 2 : 1);
    for (int y = 0; y < rows; y++) for (int x = 0; x < n; x++) {
      uint32_t r = next(), v = isNoise ? r : x * 3 + y * 5 + number * 2 + (r & 3);
      if (depth > 16) ((uint32_t *)(f->data[p] + y * f->linesize[p]))[x] = 0x3F800000 + ((v & 63) << 14);
      else if (depth > 8) ((uint16_t *)(f->data[p] + y * f->linesize[p]))[x] = isFloat ? 0x3C00 + (v & 63) : v & ((1 << depth) - 1);
      else f->data[p][y * f->linesize[p] + x] = f->format == AV_PIX_FMT_BGR0 && x % 4 == 3 ? 0 : v;
    }
  }
}

int main(void) {
  for (unsigned i = 0; i < sizeof cases / sizeof *cases; i++) {
    const Case *t = &cases[i];
    const AVCodec *codec = avcodec_find_encoder(AV_CODEC_ID_FFV1);
    AVCodecContext *c = avcodec_alloc_context3(codec);
    c->pix_fmt = av_get_pix_fmt(t->format);
    c->width = t->width;
    c->height = t->height;
    c->time_base = (AVRational){ 1, 25 };
    c->gop_size = 2;
    c->level = t->level;
    c->slices = t->slices;
    c->strict_std_compliance = -2;
    av_opt_set_int(c->priv_data, "coder", t->coder, 0);
    av_opt_set_int(c->priv_data, "context", t->context, 0);
    if (avcodec_open2(c, codec, NULL) < 0) return 1;
    sum = 0;
    add(c->extradata, c->extradata_size);
    AVPacket *k = av_packet_alloc();
    for (int n = 0; n < 3; n++) {
      AVFrame *f = av_frame_alloc();
      f->format = c->pix_fmt;
      f->width = c->width;
      f->height = c->height;
      f->pts = n;
      av_frame_get_buffer(f, 0);
      fill(f, av_pix_fmt_desc_get(c->pix_fmt), n, t->isNoise);
      if (avcodec_send_frame(c, f) < 0 || avcodec_receive_packet(c, k) < 0) return 1;
      add(k->data, k->size);
      av_packet_unref(k);
      av_frame_free(&f);
    }
    printf("%s %" PRIu64 "\n", t->format, sum);
    av_packet_free(&k);
    avcodec_free_context(&c);
  }
}
