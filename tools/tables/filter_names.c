// What filters do, and the names of their pads, as a table of Silk. run.sh compiles and runs it. Pads that an option makes are in names.silk.
#include <libavfilter/avfilter.h>
#include <stdio.h>
#include <string.h>
static void quoted(const char *text) {
  putchar('"');
  for (; *text; text++) printf(*text == '"' || *text == '\\' ? "\\%c" : "%c", *text);
  putchar('"');
}
static void pads(const AVFilter *f, int isOutput) {
  const AVFilterPad *p = isOutput ? f->outputs : f->inputs;
  unsigned n = avfilter_filter_pad_count(f, isOutput), usual = 1;
  for (unsigned i = 0; i < n; i++) usual &= !strcmp(avfilter_pad_get_name(p, i), "default");
  putchar('"');
  for (unsigned i = 0; !usual && i < n; i++) printf(i ? ",%s" : "%s", avfilter_pad_get_name(p, i));
  putchar('"');
}
int main(void) {
  const AVFilter *f;
  void *state = NULL;
  int count = 0;
  while ((f = av_filter_iterate(&state))) count++;
  printf("/// `inputs` and `outputs` are the names of pads, with commas between them, or \"\" when all are called `default`.\n");
  printf("pub struct FilterName { pub name: &'static [u8], pub full: &'static [u8], pub inputs: &'static [u8], pub outputs: &'static [u8] }\n");
  printf("pub const FILTERS: [%d]FilterName = {\n", count);
  state = NULL;
  while ((f = av_filter_iterate(&state))) {
    printf("  { ");
    quoted(f->name);
    printf(", ");
    quoted(f->description ? f->description : "");
    printf(", ");
    pads(f, 0);
    printf(", ");
    pads(f, 1);
    printf(" },\n");
  }
  printf("}\n");
  return 0;
}
