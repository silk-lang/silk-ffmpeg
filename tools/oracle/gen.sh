#!/bin/sh
# gen.sh SOURCE: writes tests/fate/cases.json again, from the makefiles of FFmpeg.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
data=$here/../../tests/fate
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
python3 -I "$here/gen_cases.py" --ffmpeg "$1" --tiers "$data/tiers.json" --index "$data/suite-index.tsv" \
  --out "$data/cases.json" --report "$work/report.json" --cache "$work/requires-cache.json"
