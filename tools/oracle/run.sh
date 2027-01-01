#!/bin/sh
# run.sh [--wasm MODULE] [ARGUMENT...]: the cases of FATE whose components are all ported, on the native program or on a module in node.
# Other arguments go to run_cases.py, such as --select REGEX, -j N and -v. Needs reference.sh, and fetch_samples.py for cases with samples.
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
cache=${SILK_FFMPEG_CACHE:-$HOME/.cache/silk-ffmpeg}
program=$root/apps/ffmpeg/.silk-cache/out/ffmpeg
if [ "${1:-}" = --wasm ]; then
  program="node $root/apps/web/cli.mjs $(cd "$(dirname "$2")" && pwd)/$(basename "$2")"
  shift 2
fi
have=$(mktemp)
trap 'rm -f "$have"' EXIT
# What cases ask for and what is no component: the programs, conversion of samples, the alpha channel in the
# scaler, zlib, which av_bits has, the character sets of av_text_subtitles, and leave to run the one case that FFmpeg calls large.
printf 'FILE_PROTOCOL\nPIPE_PROTOCOL\nFFMPEG\nFFPROBE\nAVDEVICE\nSWRESAMPLE\nSWSCALE_ALPHA\nZLIB\nICONV\nLARGE_TESTS\n' > "$have"
$program -components >> "$have"
python3 -I "$root/tools/oracle/run_cases.py" --cases "$root/tests/fate/cases.json" "$root/tests/fate/cases-damage.json" "$root/tests/fate/cases-encoders.json" --extra "$root/tests/fate/refs-extra" \
  --src "$cache/source" --samples "$cache/fate-suite" --gen "$cache/build" --ffmpeg "$program" --ffprobe "$root/apps/ffprobe/.silk-cache/out/ffprobe" \
  --seek "$root/apps/seek/.silk-cache/out/seek" \
  --have "$have" "$@"
