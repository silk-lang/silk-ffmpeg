#!/bin/sh
# The inputs of run.py, below the directory DIR: about 520 MB, from two downloads of 390 MB.
#
#   inputs.sh DIR
#
# The film is the trailer of Sintel by the Blender Foundation (CC BY 3.0), the raw pictures are pedestrian_area of Xiph's collection.
# The encoders are those of the ffmpeg in PATH, which needs libx264, libx265, libvpx, libsvtav1, libmp3lame, libopus and libvorbis.
# The files are not committed, and other versions of the encoders make others: compare times only between runs on the same files.
set -eu
mkdir -p "$1/src" && cd "$1"
f() { ffmpeg -y -v error -nostdin "$@"; }

[ -s src/film.mp4 ] || curl -fsSo src/film.mp4 https://download.blender.org/durian/trailer/sintel_trailer-1080p.mp4
# The first 120 pictures: a frame has 3110400 bytes and its line "FRAME".
[ -s src/raw.y4m ] || curl -fsSr 0-373300000 -o src/raw.y4m https://media.xiph.org/video/derf/y4m/pedestrian_area_1080p25.y4m

cp src/film.mp4 film.mp4
# Chroma on the left, as H.264 has it: with other places FFmpeg adds a scaler of its own to many graphs.
f -i src/raw.y4m -frames:v 60 -pix_fmt yuv420p -c:v rawvideo -chroma_sample_location left -f yuv4mpegpipe raw.y4m
f -i raw.y4m -frames:v 30 -f rawvideo -pix_fmt rgb24 raw.rgb
f -i src/raw.y4m -frames:v 100 -c:v libx264 -preset medium -b:v 6M h264.mp4
f -i src/raw.y4m -frames:v 100 -c:v libx265 -preset medium -b:v 4M -x265-params log-level=error -tag:v hvc1 hevc.mp4
f -i src/raw.y4m -frames:v 100 -c:v libvpx-vp9 -b:v 4M -deadline good -cpu-used 4 -row-mt 1 vp9.webm
SVT_LOG=1 f -i src/raw.y4m -frames:v 100 -c:v libsvtav1 -preset 8 -b:v 3M av1.mp4
f -i src/raw.y4m -frames:v 30 -c:v prores_ks -profile:v 3 -pix_fmt yuv422p10le prores.mov
f -i src/raw.y4m -frames:v 60 -c:v mjpeg -q:v 3 mjpeg.mov
f -i raw.y4m -c:v mpeg2video -b:v 12M -bf 2 -g 15 mpeg2.ts
f -i raw.y4m -c:v mpeg4 -b:v 6M -bf 2 mpeg4.mp4
f -i raw.y4m -c:v libvpx -b:v 5M -deadline realtime -cpu-used 5 vp8.webm
f -stream_loop 3 -i film.mp4 -vn -t 180 -ac 2 -ar 48000 -c:a pcm_s16le song.wav
f -i song.wav -ar 44100 song44.wav
f -i song.wav -c:a aac -b:a 160k song.m4a
f -i song44.wav -c:a libmp3lame -b:a 192k song.mp3
f -i song.wav -c:a libopus -b:a 128k song.opus
f -i song.wav -c:a libvorbis -q:a 5 song.ogg
f -i song.wav song.flac
f -i song.wav -c:a ac3 -b:a 192k song.ac3
f -i song.wav -t 0.1 blip.wav
f -f lavfi -i testsrc2=s=640x360,format=rgba,colorchannelmixer=aa=0.6 -frames:v 1 logo.png
