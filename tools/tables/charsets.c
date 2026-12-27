/* Prints the character sets of the text in DVB streams as Silk, as the iconv of glibc has them. See tools/tables/run.sh. */
#include <iconv.h>
#include <stdio.h>
#include <string.h>
/* The character that `n` bytes of a set stand for, or 0. */
static unsigned convert(const char *set, unsigned char *bytes, size_t n)
{
  unsigned char out[8] = { 0 };
  char *from = (char *)bytes, *to = (char *)out;
  size_t left = 2;
  iconv_t cd = iconv_open("UCS-2BE", set);
  size_t r = iconv(cd, &from, &n, &to, &left);
  iconv_close(cd);
  return r == (size_t)-1 || left ? 0 : out[0] << 8 | out[1];
}
int main(void)
{
  printf("\n/// ISO 8859-1 to 8859-15: the characters of the bytes from 0xA0 on, 0 for none. There is no 8859-12.\npub const ISO_8859: [15][96]u16 = { ");
  for (int k = 1; k <= 15; k++) {
    char set[16];
    snprintf(set, sizeof(set), "ISO-8859-%d", k);
    printf("{ ");
    for (int c = 0xA0; c < 256; c++) {
      unsigned char b[1] = { c };
      printf("0x%X, ", k == 12 ? 0 : convert(set, b, 1));
    }
    printf("}, ");
  }
  printf("}\n\n/// ISO 6937 from 0xA0 on, 0 for none and for the accents.\npub const ISO_6937: [96]u16 = { ");
  for (int c = 0xA0; c < 256; c++) {
    unsigned char b[1] = { c };
    printf("0x%X, ", convert("ISO6937", b, 1));
  }
  printf("}\n\n/// GB 2312: the characters for two bytes from 0xA1 on, 0 for none.\npub const GB_2312: [87][94]u16 = { ");
  for (int a = 0xA1; a < 0xA1 + 87; a++) {
    printf("{ ");
    for (int c = 0xA1; c < 0xFF; c++) {
      unsigned char b[2] = { a, c };
      printf("0x%X, ", convert("GB2312", b, 2));
    }
    printf("}, ");
  }
  printf("}\n\n/// An accent from 0xC0 on, the letter behind it, and the character that both are.\npub struct Accented { pub accent: u8, pub letter: u8, pub character: u16 }\n");
  int count = 0;
  for (int pass = 0; pass < 2; pass++) {
    if (pass) printf("pub const ISO_6937_ACCENTED: [%d]Accented = { ", count);
    for (int a = 0xC0; a < 0xD0; a++) for (int c = 0; c < 256; c++) {
      unsigned char b[2] = { a, c };
      unsigned v = convert("ISO6937", b, 2);
      if (!v) continue;
      if (pass) printf("{ 0x%X, 0x%X, 0x%X }, ", a, c, v);
      else count++;
    }
  }
  printf("}\n");
  return 0;
}
