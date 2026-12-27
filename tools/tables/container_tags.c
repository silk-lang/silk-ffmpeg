/* Prints the tables of codec tags of RIFF and of ISO files, one tag in a line. */
#include <stdio.h>
#include "libavformat/avformat.h"
#include "libavformat/isom.h"
#include "libavcodec/avcodec.h"
static void list(const char *name, const AVCodecTag *t)
{
  for (; t->id != AV_CODEC_ID_NONE; t++) printf("%s %u %s\n", name, t->tag, avcodec_get_name(t->id));
}

int main(void)
{
  list("RIFF_VIDEO", avformat_get_riff_video_tags());
  list("MOV_VIDEO", avformat_get_mov_video_tags());
  list("MOV_AUDIO", avformat_get_mov_audio_tags());
  list("MOV_SUBTITLE", ff_codec_movsubtitle_tags);
  list("MOV_DATA", ff_codec_movdata_tags);
  list("MP4_OBJECT", ff_mp4_obj_type);
}
