#!/bin/sh
# reference.sh SOURCE: builds the FFmpeg that everything is compared with, from the source of FFmpeg 9.1, in plain C and with the
# inputs that FATE generates. It goes to $SILK_FFMPEG_CACHE/build and never into this repository. Needs a C compiler, make and zlib.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
source=$(cd "$1" && pwd)
cache=${SILK_FFMPEG_CACHE:-$HOME/.cache/silk-ffmpeg}
mkdir -p "$cache/build" "$cache/fate-suite"
ln -sfn "$source" "$cache/source"
cd "$cache/build"
"$source/configure" --disable-x86asm --disable-inline-asm --disable-autodetect --enable-zlib --disable-doc --disable-ffplay \
  --samples="$cache/fate-suite"
make -j"${JOBS:-2}"
make -j"${JOBS:-2}" tests/tiny_psnr tests/audiomatch libavformat/tests/seek
# Some inputs are made from samples. Run this again after fetch_samples.py to get those.
# The programs leave an empty file when a sample is missing, and make takes that for a result.
[ ! -d tests/data ] || find tests/data -type f -empty -delete
# shellcheck disable=SC2046
make -k -j"${JOBS:-2}" $(cat "$here/../../tests/fate/generated-inputs.txt") 2> "$cache/inputs.log" ||
  echo "Some generated inputs are missing, mostly those that need samples: see $cache/inputs.log"
