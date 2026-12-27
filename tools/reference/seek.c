// seek.c FILE...: seeks to every time (the first 300 when the length is not known) of the first stream and prints a sum over the packet that comes next. packages/formats/wav compares.
#include "libavformat/avformat.h"
int main(int argc, char **argv) {
  av_log_set_level(AV_LOG_QUIET);
  for (int i = 1; i < argc; i++) {
    AVFormatContext *s = NULL;
    AVPacket *p = av_packet_alloc();
    uint64_t sum = 0;
    if (avformat_open_input(&s, argv[i], NULL, NULL) < 0) return 1;
    const int64_t known = s->streams[0]->duration, end = known > 0 ? known : 300;
    for (int64_t t = 0; t <= end; t++) {
      if (av_seek_frame(s, 0, t, AVSEEK_FLAG_BACKWARD) < 0) return 1;
      int r = av_read_frame(s, p);
      sum = sum * 1000003 + (r < 0 ? 77 : (uint64_t)(p->pts * 31 + p->pos * 7 + p->size));
      av_packet_unref(p);
    }
    printf("%s %lld times %llu\n", argv[i], (long long)end, (unsigned long long)sum);
    avformat_close_input(&s);
    av_packet_free(&p);
  }
}
