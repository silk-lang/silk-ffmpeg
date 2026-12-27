/* Minimal runtime for clang -fsanitize-coverage=inline-8bit-counters.
 * On exit appends one byte per counter (0/1) to "$COV_OUT.<program>". Test tooling only. */
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <errno.h>
#define MAX 4096
static unsigned char *lo[MAX], *hi[MAX];
static int n;
static void dump(void)
{
  const char *base = getenv("COV_OUT");
  char path[4096];
  FILE *f;
  if (!base) return;
  snprintf(path, sizeof(path), "%s.%s", base, program_invocation_short_name);
  if (!(f = fopen(path, "ab"))) return;
  for (int i = 0; i < n; i++)
    for (unsigned char *p = lo[i]; p < hi[i]; p++) fputc(*p != 0, f);
  fclose(f);
}
void __sanitizer_cov_8bit_counters_init(unsigned char *a, unsigned char *b)
{
  if (a == b || n == MAX) {
    if (n == MAX) abort();
    return;
  }
  for (int i = 0; i < n; i++) if (lo[i] == a) return;
  if (!n) atexit(dump);
  lo[n] = a;
  hi[n++] = b;
}
