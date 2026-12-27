/* Prints the number that the test of packages/core/hash compares with. Links with libavutil of the reference build. */
#include <inttypes.h>
#include <stdio.h>
#include <string.h>
#include <libavutil/aes.h>
#include <libavutil/aes_ctr.h>
#include <libavutil/base64.h>
#include <libavutil/blowfish.h>
#include <libavutil/camellia.h>
#include <libavutil/cast5.h>
#include <libavutil/crc.h>
#include <libavutil/des.h>
#include <libavutil/hash.h>
#include <libavutil/hmac.h>
#include <libavutil/lzo.h>
#include <libavutil/rc4.h>
#include <libavutil/tea.h>
#include <libavutil/twofish.h>
#include <libavutil/xtea.h>
static uint8_t data[4096], out[4096];
static uint64_t sum = 0xCBF29CE484222325;

static void add(const uint8_t *p, size_t len)
{
  for (size_t i = 0; i < len; i++)
    sum = (sum ^ p[i]) * 0x100000001B3;
}

static void print(const char *name)
{
  printf("%-8s 0x%016" PRIX64 "\n", name, sum);
}

/* 240 bytes in both directions, without and with an initial value. */
#define CIPHER(run, forward, backward, size) \
  for (int mode = 0; mode < 4; mode++) { \
    uint8_t iv[16]; \
    memcpy(iv, data + 100, 16); \
    run(mode < 2 ? forward : backward, out, data, 240 / size, mode & 1 ? iv : NULL, mode >= 2); \
    add(out, 240); \
  }
int main(void)
{
  uint64_t x = 1;
  for (int i = 0; i < 4096; i++) {
    x ^= x >> 12;
    x ^= x << 25;
    x ^= x >> 27;
    data[i] = (x * 0x2545F4914F6CDD1D) >> 56;
  }
  for (int i = 0; av_hash_names(i); i++) {
    struct AVHashContext *c;
    if (av_hash_alloc(&c, av_hash_names(i)) < 0)
      return 1;
    for (int len = 0; len < 300; len++) {
      av_hash_init(c);
      av_hash_update(c, data, len);
      av_hash_update(c, data + len, 2 * len);
      av_hash_final(c, out);
      add(out, av_hash_get_size(c));
    }
    av_hash_freep(&c);
  }
  print("hashes");
  for (int type = AV_HMAC_MD5; type <= AV_HMAC_SHA512; type++) {
    AVHMAC *c = av_hmac_alloc(type);
    for (int len = 0; len < 200; len++)
      add(out, av_hmac_calc(c, data, 77, data + len, len, out, sizeof(out)));
    av_hmac_free(c);
  }
  print("hmac");
  for (int id = 0; id < AV_CRC_MAX; id++)
    for (int len = 0; len < 100; len++) {
    const uint32_t crc = av_crc(av_crc_get_table(id), len, data + len, len);
    const uint8_t bytes[4] = { crc, crc >> 8, crc >> 16, crc >> 24 };
    add(bytes, 4);
  }
  print("crc");
  for (int len = 0; len < 100; len++) {
    char text[200];
    uint8_t back[100];
    av_base64_encode(text, sizeof(text), data, len);
    add((uint8_t *)text, strlen(text));
    text[len] = 0;
    const int n = av_base64_decode(back, text, sizeof(back));
    add(back, n < 0 ? 0 : n);
  }
  print("base64");
  for (int i = 0; i < 2000; i++) {
    uint8_t code[64] = { 0 };
    int in = 1 + i % 50, room = 3000;
    for (int j = 0; j < in; j++)
      code[j] = data[i + j] & (i & 1 ? 0x3F : 0xFF);
    const uint8_t error = av_lzo1x_decode(out, &room, code, &in);
    add(&error, 1);
    add(out, 3000 - room);
  }
  print("lzo");
  for (int bits = 40; bits <= 256; bits += 8) {
    const uint8_t *key = data + bits;
    if (bits % 64 == 0 && bits > 64) {
      struct AVAES *forward = av_aes_alloc(), *backward = av_aes_alloc();
      struct AVCAMELLIA *camellia = av_camellia_alloc();
      struct AVTWOFISH *twofish = av_twofish_alloc();
      av_aes_init(forward, key, bits, 0);
      av_aes_init(backward, key, bits, 1);
      av_camellia_init(camellia, key, bits);
      av_twofish_init(twofish, key, bits);
      CIPHER(av_aes_crypt, forward, backward, 16)
      CIPHER(av_camellia_crypt, camellia, camellia, 16)
      CIPHER(av_twofish_crypt, twofish, twofish, 16)
    }
    if (bits == 64 || bits == 192) {
      struct AVDES *des = av_des_alloc();
      av_des_init(des, key, bits, 0);
      CIPHER(av_des_crypt, des, des, 8)
      av_des_mac(des, out, data, 30);
      add(out, 8);
    }
    if (bits <= 128) {
      struct AVCAST5 *cast5 = av_cast5_alloc();
      av_cast5_init(cast5, key, bits);
      CIPHER(av_cast5_crypt2, cast5, cast5, 8)
    }
    struct AVBlowfish *blowfish = av_blowfish_alloc();
    struct AVRC4 *rc4 = av_rc4_alloc();
    av_blowfish_init(blowfish, key, bits / 8);
    CIPHER(av_blowfish_crypt, blowfish, blowfish, 8)
    av_rc4_init(rc4, key, bits, 0);
    av_rc4_crypt(rc4, out, data, 500, NULL, 0);
    add(out, 500);
  }
  struct AVTEA *tea = av_tea_alloc();
  struct AVXTEA *big = av_xtea_alloc(), *little = av_xtea_alloc();
  struct AVAESCTR *ctr = av_aes_ctr_alloc();
  av_tea_init(tea, data, 64);
  av_xtea_init(big, data);
  av_xtea_le_init(little, data);
  CIPHER(av_tea_crypt, tea, tea, 8)
  CIPHER(av_xtea_crypt, big, big, 8)
  CIPHER(av_xtea_le_crypt, little, little, 8)
  av_aes_ctr_init(ctr, data);
  for (int i = 0; i < 4; i++) {
    if (i == 1)
      av_aes_ctr_set_iv(ctr, data + 50);
    if (i == 2)
      av_aes_ctr_increment_iv(ctr);
    if (i == 3)
      av_aes_ctr_set_full_iv(ctr, data + 60);
    av_aes_ctr_crypt(ctr, out, data, 77);
    add(out, 77);
  }
  print("ciphers");
  return 0;
}
