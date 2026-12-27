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
# Both programs read and write files, and "-". Only the native one says so.
printf 'FILE_PROTOCOL\nPIPE_PROTOCOL\n' > "$have"
$program -components >> "$have"
python3 -I "$root/tools/oracle/run_cases.py" --cases "$root/tests/fate/cases.json" --extra "$root/tests/fate/refs-extra" \
  --src "$cache/source" --samples "$cache/fate-suite" --gen "$cache/build" --ffmpeg "$program" --ffprobe "$cache/build/ffprobe" \
  --have "$have" "$@"
