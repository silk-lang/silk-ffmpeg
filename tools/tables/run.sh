#!/usr/bin/env bash
# run.sh SOURCE BUILD: writes the generated tables again. SOURCE is the FFmpeg source and BUILD a build of it with static libraries.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -r "$work"' EXIT
libraries=("$2"/libavcodec/libavcodec.a "$2"/libswresample/libswresample.a "$2"/libavutil/libavutil.a -lz -lm -lpthread)
cc -I"$1" -I"$2" "$here/tables.c" -o "$work/tables" "${libraries[@]}"
"$work/tables" > "$work/list"
python3 "$here/tables.py" "$work/list" "$1" "$here/../../packages/core/base/src"
silk fmt "$here"/../../packages/core/base/src/{codec_id,channel_table,pixel_table,side_data_table,color,color_name}.silk
