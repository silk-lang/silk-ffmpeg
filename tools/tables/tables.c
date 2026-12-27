/* Prints the tables of the reference build that core takes from it, for tables.py. See tools/tables/run.sh. */
#include <inttypes.h>
#include <stdio.h>
#include <string.h>
#include <libavcodec/avcodec.h>
#include <libavcodec/codec_desc.h>
#include <libavutil/channel_layout.h>
#include <libavutil/pixdesc.h>
int main(void)
{
  const AVCodecDescriptor *d = NULL;
  while ((d = avcodec_descriptor_next(d)))
    printf("codec %u %d %d %d %s\n", d->id, d->type, av_get_bits_per_sample(d->id), av_get_exact_bits_per_sample(d->id), d->name);

  void *state = NULL;
  const AVChannelLayout *l;
  while ((l = av_channel_layout_standard(&state))) {
    char name[64];
    av_channel_layout_describe(l, name, sizeof(name));
    printf("layout %d 0x%" PRIx64 " %s\n", l->nb_channels, l->u.mask, name);
  }
  for (int i = 0; i < 64; i++) {
    char name[16];
    av_channel_name(name, sizeof(name), i);
    printf("channel %d %s\n", i, strncmp(name, "USR", 3) ? name : "-");
  }

  const AVPixFmtDescriptor *p = NULL;
  while ((p = av_pix_fmt_desc_next(p))) {
    printf("pixel %d %d %d %d 0x%" PRIx64, av_pix_fmt_desc_get_id(p), p->nb_components, p->log2_chroma_w, p->log2_chroma_h, p->flags);
    for (int i = 0; i < 4; i++)
      printf(" %d,%d,%d,%d,%d", p->comp[i].plane, p->comp[i].step, p->comp[i].offset, p->comp[i].shift, p->comp[i].depth);
    printf(" %s\n", p->name);
  }
  return 0;
}
