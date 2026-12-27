// The names of codecs, profiles and formats for people, as tables of Silk. run.sh compiles and runs it.
#include <libavcodec/avcodec.h>
#include <libavformat/avformat.h>
#include <stdio.h>
#include <string.h>
static const AVProfile *lists[64];
static int starts[64], counts[64], lists_nb, profiles_nb;

// `before`, the text as a string of Silk, and `after`.
static void quoted(const char *before, const char *text, const char *after) {
  printf("%s\"", before);
  for (; *text; text++) printf(*text == '"' || *text == '\\' ? "\\%c" : "%c", *text);
  printf("\"%s", after);
}

int main(void) {
  const AVCodecDescriptor *d = NULL;
  const AVInputFormat *f;
  void *state = NULL;
  int codecs = 0, formats = 0;
  while ((d = avcodec_descriptor_next(d))) {
    int i = 0;
    codecs++;
    if (!d->profiles) continue;
    while (i < lists_nb && lists[i] != d->profiles) i++;
    if (i < lists_nb) continue;
    lists[lists_nb] = d->profiles;
    starts[lists_nb] = profiles_nb;
    while (d->profiles[counts[lists_nb]].profile != AV_PROFILE_UNKNOWN) counts[lists_nb]++;
    profiles_nb += counts[lists_nb++];
  }
  while ((f = av_demuxer_iterate(&state))) formats += !!f->long_name;

  printf("pub struct ProfileName { pub number: i32, pub name: &'static [u8] }\n/// The profiles of all codecs, one codec after the other.\n");
  printf("pub const PROFILES: [%d]ProfileName = {\n", profiles_nb);
  for (int i = 0; i < lists_nb; i++)
    for (int k = 0; k < counts[i]; k++) {
    printf("  { %d, ", lists[i][k].profile);
    quoted("", lists[i][k].name, " },\n");
  }
  printf("}\n\n/// `first` and `count` are its profiles in `PROFILES`.\npub struct CodecName { pub name: &'static [u8], pub full: &'static [u8], pub first: u8, pub count: u8 }\n");
  printf("pub const CODECS: [%d]CodecName = {\n", codecs);
  while ((d = avcodec_descriptor_next(d))) {
    int i = 0;
    while (i < lists_nb && lists[i] != d->profiles) i++;
    quoted("  { ", d->name, ", ");
    quoted("", d->long_name ? d->long_name : "", ", ");
    printf("%d, %d },\n", d->profiles ? starts[i] : 0, d->profiles ? counts[i] : 0);
  }
  printf("}\n\npub struct FormatName { pub name: &'static [u8], pub full: &'static [u8] }\npub const FORMATS: [%d]FormatName = {\n", formats);
  state = NULL;
  while ((f = av_demuxer_iterate(&state)))
    if (f->long_name) {
    quoted("  { ", f->name, ", ");
    quoted("", f->long_name, " },\n");
  }
  printf("}\n");
  return 0;
}
