# Testing

The reference is FFmpeg 9.1, built in plain C. Where C gives exact output, the port gives the same bytes. Where C uses floats, FFmpeg's own tolerances apply and are not widened.

## What there is

| Layer | Command | Needs | What it finds |
| --- | --- | --- | --- |
| Tests of packages | `silk test -j 2` | only Silk | mistakes in a function, against tables and checksums that C programs in `tools/reference` made |
| Samples | the same command, `tests/conformance` | only Silk | any change in decoded sound, packets or times of 38 files |
| WebAssembly | `node apps/web/test.mjs [MODULE]` | node | a wasm module that differs from the native program. `apps/player/out/player.wasm` only plays |
| Packages | `silk build --all -j 2` | only Silk | a module that does not compile and that no program uses yet, which `silk build` does not look at |
| Browser | `node apps/web/browser_test.mjs` | Chrome or Chromium | broken reading in a worker or with JSPI |
| The package for pages | `node apps/npm/browser_test.mjs` | Chrome or Chromium, samples of FATE | other times, order, pictures or sound from the module, from WebCodecs, or when one takes over from the other |
| FATE | `sh tools/oracle/run.sh` | FFmpeg's source, a C compiler | any difference in what is ported, by FFmpeg's own cases |

## Speed of what people do most

47 jobs, by `tools/bench/run.py` with the files of `tools/bench/inputs.sh`. Seconds of CPU time with one CPU for each run and one job at a time, with the start of the program, the smallest of the runs in turn with the others, on a virtual Xeon with AVX-512.
The port is `748d59d`, built with the compiler of silk-lang/silk at `5feea0df4`, which no release has yet. C is FFmpeg 9.1 without assembly, and "with assembly" is the same source with it, which takes AVX2 and AVX-512 where the CPU has them.
**LLVM** and **Direct** are what the first two commands make: a program with all of its code twice. This CPU takes the second one, with vectors of 256 bits, which is from LLVM in both.
**C in wasm** is FFmpeg 9.1 itself, with dav1d for AV1, compiled by Emscripten with Clang 18, `-O3` and vectors of 128 bits, by `tools/bench/emscripten.sh`. It ran in the same node as the two modules of the port.
"With assembly", LLVM and Direct are the smallest of 10 runs, measured together, the three of wasm the smallest of 4, together as well, and C the smallest of 4.

```sh
silk build -m ffmpeg -O3 --backend=llvm
silk build -m ffmpeg -O3
silk build -m web
silk build -m web --target web_llvm
sh tools/bench/inputs.sh DIR
python3 -I tools/bench/run.py --inputs DIR --rounds 10 asm=PATH/TO/ffmpeg port=apps/ffmpeg/.silk-cache/out/ffmpeg
```

| | C | with assembly | LLVM | Direct | LLVM / assembly | C in wasm | wasm, Direct | wasm, LLVM | wasm Direct / C |
| --- | -: | -: | -: | -: | -: | -: | -: | -: | -: |
| start, 0.1 s of sound | 0.006 | 0.006 | 0.005 | 0.005 | 0.90 | 0.61 | 0.21 | 0.24 | 0.34 |
| h264 decode 1080p | 2.00 | 0.86 | 0.83 | 0.84 | 0.97 | 3.84 | 2.01 | 1.88 | 0.52 |
| h264+aac film decode | 5.74 | 2.54 | 2.43 | 2.43 | 0.96 | 9.90 | 5.74 | 5.22 | 0.58 |
| hevc decode 1080p | 2.64 | 1.11 | 1.00 | 1.00 | 0.90 | 3.98 | 2.60 | 2.34 | 0.65 |
| vp9 decode 1080p | 2.55 | 0.80 | 0.77 | 0.76 | 0.96 | 4.71 | 2.11 | 1.90 | 0.45 |
| av1 decode 1080p | 4.86 | 0.99 | 0.95 | 0.95 | 0.96 | 6.72 | 3.79 | 3.52 | 0.56 |
| prores decode 1080p | 0.81 | 0.62 | 0.48 | 0.48 | 0.77 | 2.28 | 1.19 | 1.04 | 0.52 |
| mjpeg decode 1080p | 0.57 | 0.34 | 0.27 | 0.26 | 0.78 | 1.48 | 0.78 | 0.81 | 0.52 |
| aac decode | 0.35 | 0.26 | 0.19 | 0.19 | 0.74 | 1.51 | 0.70 | 0.75 | 0.46 |
| mp3 decode | 0.37 | 0.30 | 0.28 | 0.28 | 0.95 | 1.57 | 0.79 | 0.81 | 0.50 |
| opus decode | 0.66 | 0.56 | 0.50 | 0.51 | 0.89 | 1.90 | 1.12 | 1.14 | 0.59 |
| vorbis decode | 0.48 | 0.37 | 0.26 | 0.26 | 0.70 | 1.72 | 0.88 | 0.91 | 0.51 |
| flac decode | 0.29 | 0.24 | 0.15 | 0.15 | 0.62 | 1.81 | 0.55 | 0.71 | 0.30 |
| aac encode | 1.52 | 1.53 | 1.21 | 1.18 | 0.79 | 3.56 | 2.28 | 2.13 | 0.64 |
| opus encode | 3.08 | 2.76 | 0.99 | 0.99 | 0.36 | 5.02 | 1.89 | 1.71 | 0.38 |
| flac encode | 0.46 | 0.38 | 0.30 | 0.30 | 0.79 | 1.57 | 0.94 | 0.93 | 0.60 |
| mjpeg encode 1080p | 1.78 | 0.79 | 0.61 | 0.60 | 0.77 | 3.53 | 1.68 | 1.72 | 0.48 |
| mpeg4 encode 1080p | 0.74 | 0.36 | 0.34 | 0.34 | 0.96 | 2.69 | 1.56 | 1.30 | 0.58 |
| png encode 1080p | 2.50 | 2.37 | 1.06 | 1.05 | 0.45 | 5.06 | 2.21 | 1.85 | 0.44 |
| gif 480p | 0.20 | 0.18 | 0.15 | 0.15 | 0.86 | 1.33 | 0.62 | 0.75 | 0.46 |
| scale 1080p to 720p | 1.13 | 0.16 | 0.11 | 0.11 | 0.66 | 2.26 | 0.64 | 0.75 | 0.28 |
| scale 1080p to 720p bilinear | 0.68 | 0.13 | 0.087 | 0.087 | 0.68 | 1.83 | 0.56 | 0.68 | 0.30 |
| yuv420p to rgb24 | 0.23 | 0.12 | 0.091 | 0.092 | 0.76 | 1.21 | 0.57 | 0.66 | 0.47 |
| yuv420p to rgba | 0.20 | 0.12 | 0.098 | 0.095 | 0.79 | 1.20 | 0.59 | 0.70 | 0.50 |
| rgb24 to yuv420p | 0.68 | 0.21 | 0.11 | 0.11 | 0.54 | 1.83 | 0.65 | 0.74 | 0.35 |
| overlay with alpha | 0.098 | 0.067 | 0.058 | 0.057 | 0.86 | 1.18 | 0.47 | 0.63 | 0.40 |
| crop, pad, flip, fade | 0.34 | 0.27 | 0.13 | 0.13 | 0.48 | 0.94 | 0.52 | 0.57 | 0.55 |
| transpose | 0.23 | 0.15 | 0.10 | 0.10 | 0.69 | 0.86 | 0.49 | 0.50 | 0.57 |
| resample 44.1 to 48 kHz | 0.39 | 0.14 | 0.13 | 0.13 | 0.89 | 1.28 | 0.61 | 0.63 | 0.48 |
| volume and mix | 0.20 | 0.16 | 0.12 | 0.12 | 0.73 | 1.46 | 0.57 | 0.62 | 0.39 |
| remux mp4 to mkv | 0.052 | 0.036 | 0.030 | 0.028 | 0.82 | 0.66 | 0.35 | 0.48 | 0.53 |
| remux mp4 to ts | 0.041 | 0.035 | 0.027 | 0.027 | 0.77 | 0.64 | 0.35 | 0.45 | 0.54 |
| thumbnail jpeg | 1.79 | 0.77 | 0.67 | 0.66 | 0.87 | 4.10 | 1.83 | 1.81 | 0.45 |
| film to mpeg4+aac 480p | 6.41 | 2.09 | 1.88 | 1.86 | 0.90 | 10.83 | 5.19 | 4.60 | 0.48 |
| mpeg2 decode 1080p | 0.35 | 0.22 | 0.18 | 0.18 | 0.85 | 1.59 | 0.74 | 0.71 | 0.46 |
| mpeg4 decode 1080p | 0.31 | 0.22 | 0.18 | 0.18 | 0.82 | 1.60 | 0.68 | 0.71 | 0.43 |
| vp8 decode 1080p | 1.29 | 0.37 | 0.36 | 0.36 | 0.96 | 2.75 | 1.24 | 0.95 | 0.45 |
| ac3 decode | 0.30 | 0.21 | 0.19 | 0.19 | 0.91 | 1.36 | 0.74 | 0.75 | 0.54 |
| ac3 encode | 0.20 | 0.17 | 0.15 | 0.15 | 0.89 | 1.08 | 0.57 | 0.63 | 0.53 |
| prores encode 1080p | 0.76 | 0.61 | 0.30 | 0.30 | 0.49 | 2.05 | 1.10 | 1.01 | 0.54 |
| loudnorm | 2.94 | 2.51 | 1.13 | 1.13 | 0.45 | 3.83 | 2.19 | 1.80 | 0.57 |
| equalizer | 0.15 | 0.14 | 0.12 | 0.13 | 0.92 | 1.01 | 0.49 | 0.57 | 0.49 |
| yadif 1080p | 1.71 | 0.31 | 0.19 | 0.19 | 0.61 | 2.60 | 0.89 | 0.80 | 0.34 |
| gblur 1080p | 0.60 | 0.22 | 0.18 | 0.17 | 0.79 | 1.41 | 0.63 | 0.62 | 0.45 |
| unsharp 1080p | 0.84 | 0.81 | 0.16 | 0.16 | 0.19 | 2.00 | 0.61 | 0.66 | 0.31 |
| xfade 1080p | 3.57 | 0.56 | 0.45 | 0.45 | 0.79 | 6.36 | 1.72 | 1.41 | 0.27 |
| ssim 1080p | 0.26 | 0.12 | 0.11 | 0.11 | 0.86 | 0.95 | 0.49 | 0.51 | 0.51 |

- **On this CPU the port took less time than FFmpeg with assembly in all 47 jobs**, 0.74 times as much in the mean (geometric) with LLVM and with Direct, and 0.40 times that of C. A run before it, of 12 rounds, gave 47 of 47 and 0.73.
- **Some video is close**, so these also ran in 15 pairs, one right after the other. LLVM to assembly in the middle, and how many of 15 were faster: H.264 0.97 (13), the film 0.96 (15), the encoder for MPEG-4 0.96 (14), VP9 0.97 (13), VP8 0.95 (15),
  AV1 0.92 (13), MP3 0.95 (15). With Direct 0.95 to 0.97, and 13 to 15. The start is 5.9 ms against 7.2 in the middle, with assembly and without.
- **A CPU without AVX2 takes the first program, which does not win everywhere.** FFmpeg with `-cpuflags mmx+mmxext+sse+sse2+sse3+ssse3+sse4.1+sse4.2+cmov+aesni` against the program from LLVM with `--also=none`, 5 rounds, on the same CPU: 29 of 47 jobs
  took less time, 0.87 times as much in the mean. The scaler took 1.7 to 2.1 times as long, `xfade` 1.6, RGB to YUV 1.3, HEVC 1.2. (AV1 took 2.2 times as long, but the flag does not reach dav1d, which kept AVX-512.)
- Other CPUs were not measured, nor ARM, nor more than one thread.
- **In wasm the port took less time than FFmpeg in all 47 jobs**, 0.46 times as much with Direct and 0.47 with LLVM. Part of it is the start, 0.2 s against 0.6. Without that the jobs that copy, crop or turn were not clearly faster, so three of them ran once and five
  times over: each time more took 0.107 s against 0.120 (`crop`, `pad`, `hflip`, `fade`), 0.163 against 0.250 (`transpose`) and 0.051 against 0.077 (to Matroska) with Direct. Only reading raw video is as fast as in C.
- The module from LLVM is faster than that of Direct in long jobs with video, and slower where the start counts.
- All jobs gave the same packets or samples as C, for LLVM, Direct and both modules (`--check C`; AV1 against dav1d by the checksum of the pictures). FFmpeg in wasm gives others than C for AAC, MPEG-4 encoding and the film.
- FATE, with the 2 cases of `cases-damage.json`, gave 2,003 of 2,007 on each of these: LLVM, Direct, Direct with bounds checks in both halves, Direct with bounds checks and `--also=none`, `noVectors`, and the modules from Direct and from LLVM. The 4 are `vsynth_lena-mov-bgr24`,
  `-mov-bpp15`, `-mov-bpp16` and `vsynth_lena-v410`, which failed before, too. The 18 cases of AV1 pass with LLVM and Direct. The first program ran 659 cases of FATE on an emulated CPU without AVX2 (`qemu-x86_64 -cpu Nehalem`), all with the right result.
- About 7,200 damaged files at `964bc67` (4,000 of them H.264, the others of the other formats of the table and a few more), and 1,500 of H.264 at `147741b`, gave the same with AVX2 and bounds checks, with Direct and bounds checks, and with `noVectors`, and none ended a program.
- The thumbnail does not decode the pictures before the one that it wants when no other picture and no filter needs them.
- With the compiler 13290 there is no second program, `gblur` and the encoder for FLAC take two times as long in wasm, and the module from LLVM fails for its small stack (`wasm_llvm_stack` in [COMPILER.md](COMPILER.md)).

What follows is from before, at `0fcc490` or earlier.

**The module without SIMD** (`web_scalar`) keeps the scalar code (`HAS_VECTORS`), so it is about as fast as before: 1.01 times in the mean of 28 jobs, 3 rounds. ProRes takes 1.37 s in place of 1.78, MPEG-4 encoding
2.76 in place of 3.21. The slowest against before are the encoder for MJPEG (2.16 s, 2.10 before) and VP9 (3.31, 3.26 before). It passes the same cases of FATE as the default module.

What is left, by profiles: entropy coding, which has no vectors in C either, and with 128 bits the width: the assembly of AV1, the scaler and `xfade` has twice or four times that.

## Results of milestones 5, 6, and 7

### Milestone 7 wave 5 (`integrate/milestone-7-wave5`)

Silk `13266-8c185387645f`, x86-64 Linux, node 22, HeadlessChrome 158, `-j 1`, plain-C FFmpeg 9.1 reference. Merges `port/mjpeg-tier4` (5/5 -> 10/10), `port/text-subtitles-tier4` (6/6 -> 25/25), `port/dxv-notchlc-vbn-tier4` (4/4 -> 7/7), `port/filters-video-tier4` (4/4 -> 71/71), `port/wma-tier4` (`xma1`/`xma2` -> 6/9), and `port/flv-swf-tier4` (`kux`/`avm2` -> 7/7).

| Check | Result |
| --- | --- |
| `bash -n tools/tables/run.sh`, `sh -n tools/oracle/run.sh`, `scaffold.py --check`, `notice.py --check` | all exit 0 |
| `tools/tables/wmapro.py` + `silk fmt` | zero-diff reproducible |
| Rule 7 (`av_gpl_filters` isolation) | only `packages/all_gpl/silk.toml` depends on `av_gpl_filters`; LGPL `apps/ffmpeg -components` excludes all 13 GPL filters added in M6/M7 |
| Builds (6 modified libs + all 7 app targets) | `ffmpeg` (`-O3 -fbounds-checks`, `1,811`), `ffprobe` (`1,799`), `seek` (`1,767`), `player.wasm` (`145`), `mp4.wasm` (`310`), `webm.wasm` (`401`), `av.wasm` (`1,797`) (all exit 0) |
| `silk test -j 1` / `packages/net/http` `silk test -j 1` | `av_all_gpl` 40/40, `av_native` 40/40, `conformance` 92/92 / `av_net_http` 43/43 |
| `node apps/web/test.mjs apps/web/out/av.wasm` | 38 samples decoded, copied, written, played and sought; 5,248 KiB |
| `node apps/npm/browser_test.mjs /usr/bin/google-chrome` | 3/3 MP4/M4A pass (`seek`, `WebCodecs`, `stopped`, `own`) |
| Cross-component checks (native `-O3 -fbounds-checks` + `av.wasm`) | 8/8 exact: `vbn` raw (`768B`) & dxt5 (`1,024B`) e2e, `avm2` file mux (`1,159B`), `kux` auto-probe (`234B`), `pal75bars` (`4,608B`), `pal100bars` (`4,608B`), `colorspectrum` (`36,864B`), `colorchart` (`4,608B`) |
| FATE `cases-av1.json`: native (`-O3 -fbounds-checks`) / wasm | **18 of 18** / **18 of 18** |
| Targeted wasm oracles (`apps/web/out/av.wasm`, `-O3 -fbounds-checks`) | `^fifo` **1 of 1**; `aiff\|caf\|w64\|(^\|[-_])au([-_]\|$)\|voc\|sln` **10 of 10** |
| FATE `cases.json` (unfiltered, incl. `AVDEVICE`): native (`-O3 -fbounds-checks`, 7 disjoint slices) | **2,005 of 2,005** (`^[a-e]` 277, `^[f-g]` 253, `^h` 424, `^[i-l]` 90, `^[m-r]` 235, `^s` 394, `^[t-z]` 332; 0 failures, incl. `fifo-muxer-h264`) |

**Component counts:** `python3 -I tools/scaffold/scaffold.py --status` reports **151 of 152** packages with code. `apps/ffmpeg -components` reports **1,482** unique LGPL components (`1,500` raw lines: `BSF` 69 raw / 51 unique because `FILTER_UNITS_BSF` and `TRACE_HEADERS_BSF` are each printed 10 times, `DECODER` 392, `DEMUXER` 241, `ENCODER` 160, `FILTER` 377, `INDEV` 1, `MUXER` 163, `PARSER` 65, `PROTOCOL` 32), plus **30** optional GPL filters in `packages/gpl/filters` (**1,512** unique combined; **1,510 of 2,219** matched in `docs/inventory/components.tsv`: 314/314 tier 1, 592/628 tier 2, 392/431 tier 3, 212/506 tier 4).

**Sizes** (`raw` / `gzip` bytes): `apps/player/out/player.wasm` `219,258` / `95,603` (0 B raw growth vs `d5649d8`); `apps/npm/mp4.wasm` `1,638,804` / `618,923` (0 B raw growth vs `d5649d8`); `apps/npm/webm.wasm` `1,401,385` / `494,230` (0 B raw growth vs `d5649d8`); `apps/web/out/av.wasm` `28,302,876` / `9,258,957`; `apps/ffmpeg` (`-O3 -fbounds-checks`) `54,474,496` / `17,879,897`.

**Honest note:** on stdout pipes, `avm2` matches `REF == PORT` (`1,159B`, `ndiff=0`), while `apps/web/cli.mjs` wraps stdout as a seekable memory file so `avm2` backpatches `file_size`/`frame_count`; writing to files gives `REF == PORT == av.wasm` (`1,159B`, 0 diffs). The full unfiltered wasm FATE oracle was last run on `261c542` (`2,000 of 2,000` runnable).

### Milestone 7 wave 4 (`integrate/milestone-7-wave4`)

Silk `13266-8c185387645f`, x86-64 Linux, node 22, HeadlessChrome 158, `-j 1`, plain-C FFmpeg 9.1 reference. Merges `port/legacy-formats` (24/157 tier-4, 151st/152 package), `port/older-formats-tier4` (4/4 -> 57/57), `port/legacy-audio-part2` (+3 -> 25/29), `port/filters-colour-part3` (+5 -> 40/43), `port/legacy-video-part2` (+10 -> 33/134), and `port/filters-video-special-part2` (+10 -> 23/41), on top of completed milestones 5 and 6 and earlier milestone 7 waves.

| Check | Result |
| --- | --- |
| `bash -n tools/tables/run.sh`, `sh -n tools/oracle/run.sh`, `scaffold.py --check`, `notice.py --check` | all exit 0 |
| `tools/tables/{legacy_audio_p2,legacy_video_p2}.py` + `silk fmt` | both zero-diff reproducible |
| Rule 7 (`av_gpl_filters` isolation) | only `packages/all_gpl/silk.toml` depends on `av_gpl_filters`; LGPL `apps/ffmpeg -components` excludes all 13 GPL filters added in M6/M7 |
| Builds (`apps/{ffmpeg -O3 -fbounds-checks,ffprobe,seek,player,npm,web}`) | `ffmpeg` `1,800` modules, `ffprobe` `1,788`, `seek` `1,756`, `player.wasm` `145`, `mp4.wasm` `310`, `webm.wasm` `401`, `av.wasm` `1,786` (all exit 0) |
| `silk test -j 1` / `packages/net/http` `silk test -j 1` | `av_all_gpl` 40/40, `av_native` 40/40, `conformance` 92/92 / `av_net_http` 43/43 |
| `node apps/web/test.mjs apps/web/out/av.wasm` | 38 samples decoded, copied, written, played and sought; 5,184 KiB |
| `node apps/npm/browser_test.mjs /usr/bin/google-chrome` | 3/3 MP4/M4A pass (`seek`, `WebCodecs`, `stopped`, `own`) |
| Cross-component checks (native `-O3 -fbounds-checks` + `av.wasm`) | 10/10 exact: `avr` e2e (`64B`), `dfpwm` e2e (`8,192B`), `xbin` (`205B`), `idf` (`202B`), `geq` (`2,304B`), `palettegen+paletteuse` (`3,584B`), `haldclut` (`2,304B`), `deflicker` (`5,760B`), `bitplanenoise` (`2,304B`), `midequalizer` (`2,304B`) |
| FATE `cases-av1.json`: native (`-O3 -fbounds-checks`) / wasm | **18 of 18** / **18 of 18** |
| Targeted wasm oracles (`apps/web/out/av.wasm`, `-O3 -fbounds-checks`) | `^fifo` **1 of 1**; `aiff\|caf\|w64\|(^\|[-_])au([-_]\|$)\|voc\|sln` **10 of 10** |
| FATE `cases.json` (unfiltered, incl. `AVDEVICE`): native (`-O3 -fbounds-checks`, 7 disjoint slices) | **2,005 of 2,005** (`^[a-e]` 277, `^[f-g]` 253, `^h` 424, `^[i-l]` 90, `^[m-r]` 235, `^s` 394, `^[t-z]` 332; 0 failures, incl. `fifo-muxer-h264`) |

**Component counts:** `python3 -I tools/scaffold/scaffold.py --status` reports **151 of 152** packages with code. `apps/ffmpeg -components` reports **1,459** unique LGPL components (`1,477` raw lines: `BSF` 69 raw / 51 unique because `FILTER_UNITS_BSF` and `TRACE_HEADERS_BSF` are each printed 10 times, `DECODER` 376, `DEMUXER` 240, `ENCODER` 159, `FILTER` 373, `INDEV` 1, `MUXER` 162, `PARSER` 65, `PROTOCOL` 32), plus **30** optional GPL filters in `packages/gpl/filters` (**1,489** unique combined; **1,487 of 2,219** matched in `docs/inventory/components.tsv`: 314/314 tier 1, 592/628 tier 2, 392/431 tier 3, 189/506 tier 4).

**Sizes** (`raw` / `gzip` bytes): `apps/player/out/player.wasm` `219,258` / `95,603` (0 B raw growth vs `015c904`); `apps/npm/mp4.wasm` `1,638,804` / `618,923` (0 B raw growth vs `015c904`); `apps/npm/webm.wasm` `1,401,385` / `494,230` (0 B raw growth vs `015c904`); `apps/web/out/av.wasm` `28,120,839` / `9,200,889`; `apps/ffmpeg` (`-O3 -fbounds-checks`) `54,119,352` / `17,768,947`.

**Honest note:** the full unfiltered wasm FATE oracle was last run on `261c542` (`2,000 of 2,000` runnable); later waves ran `cases-av1.json`, `^fifo`, and `aiff|caf|w64|au|voc|sln` on `av.wasm` plus full unfiltered native FATE.

## Results of milestone 3

### Completion (`integrate/milestone-3`, `261c542`)

Silk `13266-8c185387645f`, x86-64 Linux, node 22, HeadlessChrome 158, `-j 1`, plain-C FFmpeg 9.1 reference. Merges `port/net` (`2a21802`), `port/npm-webm` (`0a91b3e`), `port/av1` (`31085ea`), and `port/vvc` (`e2f2538`).

| Check | Result |
| --- | --- |
| `silk fmt --check .`, `scaffold.py --check`, `notice.py --check` | all exit 0 |
| `silk build --all -j 1` / `silk build -j 1` / `apps/npm` `webm` | `161/161` (`2m 35s`) / `6/6` / `391` modules (`8.1s`) |
| `silk test -j 1` / `packages/net/http` `silk test -j 1` | `av_all_gpl` 37/37, `av_native` 40/40, `conformance` 81/81 / `av_net_http` 43/43 |
| `node apps/web/test.mjs apps/web/out/av.wasm` | 38 samples decoded, copied, written, played and sought; 3,008 KiB |
| `node apps/npm/browser_test.mjs /usr/bin/google-chrome` | 3/3 MP4/M4A pass (`seek`, `WebCodecs`, `stopped`, `own`); WebM smoke `13` pictures |
| FATE `cases.json`: native (`-O3 -fbounds-checks`) | **2,000 of 2,000** runnable (0 failures) |
| FATE `cases.json`: wasm (`apps/web/out/av.wasm`, 9 disjoint batches) | **2,000 of 2,000** runnable (0 failures): `^[a-e]` 277, `^f` 227, `^g` 24, `^h264` 227, `^hevc` 197, `^[i-l]` 90, `^[m-r]` 235, `^s` 391, `^[^a-s]` 332 |
| FATE `cases-av1.json`: native (`-O3 -fbounds-checks`) / wasm | **18 of 18** / **18 of 18** |
| VVC spot-checks (`-O3 -fbounds-checks` vs plain-C FFmpeg 9.1) | `10b422_L_5.bit` (17f), `IBC_B_Tencent_2.bit` (17f), `WPP_A_3.bit` (49f) exact; `OPI_B_3.bit` rejected (`rc=69`); `port/vvc` (`e2f2538`) verified 31/31 single-layer conformance streams exact and 2 multilayer streams rejected (`PATCHWELCOME`) |
| Loopback HTTP/HTTPS and `cache:` (`-O3 -fbounds-checks`) | HTTP `rc=0`, HTTPS (`-tls_verify 0` and `-tls_verify 1` with `ca_file` exact, untrusted rejected), `cache:` `-ss 1000000` (`rc=0`, 0 B) |

**Sizes of completed milestone 3** (`raw` / `gzip` bytes): `apps/player/out/player.wasm` `216,171` / `94,584`; `apps/npm/mp4.wasm` `1,492,798` / `570,439`; `apps/npm/webm.wasm` `856,379` / `332,437`; `apps/web/out/av.wasm` `14,225,663` / `4,190,414`; `apps/ffmpeg` (`-O0`) `68,525,232` / `10,216,821`; `apps/ffmpeg` (`-O3 -fbounds-checks`) `26,531,816` / `8,562,708`.

**The 11 cases of 2,011 that do not run** need components outside milestone 3: `AVDEVICE` 3 (`sub-cc`, `sub-cc-realtime`, `sub-cc-scte20`), `IFF_DEMUXER` 3 (`dsf-dst`, `dsf-dst-dsd`, `dsf-dst-dsd-pcm`), `VOBSUB_DEMUXER` 3 (`shortest-sub`, `sub2video`, `sub2video_basic`), `FIFO_MUXER` 1 (`fifo-muxer-h264`), and `DCA_DECODER` 1 (`filter-overlay-dvdsub-2397`).

### First half of milestone 3

HEVC, VP8, VP9, WebP, Opus, Vorbis, MP3, MPEG-TS, Ogg, subtitles and the filters together, by somebody who had not written them. Compiler 13080-67ce11dc902f, x86-64 Linux, node 22.24, Chromium 159. The reference for whole files is FFmpeg 9.1 in plain C
with only the components of the port and with new memory set to 0, since both decide between all formats that they know.

| Check | Result |
| --- | --- |
| `silk test` with `-O0`, with `-O3 --no-cache`, with `--backend=llvm --leak-check --no-cache` | 39 in `av_native`, 37 in `av_all_gpl`, 76 in `conformance`, no failure, no leak |
| FATE: native `-O0`, Direct `-O3` with and without checks of bounds, LLVM `-O3`; wasm from Direct, and without SIMD | 1,952 of 1,953 for each of the six |
| FATE: wasm from LLVM | 1,294 of 1,953. All others but one fail since its stack is too small ([`wasm_llvm_stack`](COMPILER.md)). With a stack of 1 MiB, put into the finished module, 1,952 |
| `test.mjs` for the three modules and `player.wasm`, `browser_test.mjs` of `apps/web` and `apps/npm` | 38 samples for each of the three; 4 of 4 in a worker and 4 of 4 with JSPI; no difference in the second |

**The case that fails:** `ffmpeg-print-graphs-compact` asks for `-print_graphs_file`, which is not ported.

**The 58 cases that do not run**, of 2,011, need a component that is not here:

| Component | Cases |
| --- | -: |
| AV1: decoder 16, parser 4, `av1_metadata` 3, `av1_frame_merge` and `av1_frame_split` 2, the raw demuxer 1, that of OBUs 1 | 27 |
| Demuxers of raw PCM | 11 |
| The protocol `md5` | 6 |
| The demuxers of VobSub, 3, and of IFF, 3 | 6 |
| The device `lavfi` with a `movie` of MPEG-2 for closed captions. It is here, the decoder of MPEG-2 is not | 3 |
| The protocol `concat` | 2 |
| `fifo`, `streamhash`, and the decoder of DTS | 3 |

**Whole files**, success and all of the output, on Direct `-O3`. 126 files made with many settings of x265, libvpx, libopus, libvorbis, LAME and FFmpeg's own encoders, in each container that takes them, and the files of FATE, up to 6 MB each. Each was decoded with one thread, with frame threads and
slice threads, sought, copied to 14 formats, scaled, resampled, encoded and shown with `ffprobe`. No run is left out:

| Files | Compared | Equal | Fail in both | Different |
| --- | -: | -: | -: | -: |
| Made files of HEVC, VP8, VP9, Opus, Vorbis, MP1 to MP3 | 8,344 | 5,097 | 3,218 | 29 |
| FATE: all containers and codecs of the port | 10,800 | 6,370 | 4,423 | 7 |
| Encoders of sound, with options | 1,152 | 1,152 | 0 | 0 |
| Subtitles: every reader with every encoder and muxer | 992 | 509 | 483 | 0 |
| Random filters with random options | 3,240 | 2,026 | 1,207 | 7 |
| All extensions of the muxers | 588 | 72 | 516 | 0 |
| 223 files in 71 codecs that are not here, copied and sought | 2,453 | 1,516 | 902 | 35 |
| `ffprobe` with all sections on all of these | 4,138 | 3,875 | 259 | 4 |

Most that fail in both are copies into a container that cannot hold the codec. The 82 that differ:

- 33 runs where both fail and FFmpeg leaves the start of a WAV header behind, and one that both end with an error, with another number of packets before.
- 6 where FFmpeg gives another result from run to run or for another number of threads: `h264_intra_first-small.ts`, `empty_edit_5s.mp4` and `mov-frag-encrypted.mp4`, which are damaged.
- 7 with more than 50 outputs of `split`, where FFmpeg fails by a race.
- 4 decode MP3 with the decoder of MP2, 1 is a copy to `ismv` that stops FFmpeg, 28 are Dirac without its parser: see [below](#known-differences). 2 copy AV1 to IVF, which needs `av1_metadata`, and say so.

2,100 of the runs again without `bitexact`: they differ only in the numbers that both choose at random, in Matroska and Ogg. This found that `now` was no date and that encrypted files always began with the same counter.

**Damaged files.** Files with bytes changed, taken out, doubled or cut off, and random bytes, through the new demuxers, parsers, decoders, bitstream filters, filters, readers of subtitles, and `ffprobe`, with one thread and with several:

| Build | Runs |
| --- | -: |
| Direct `-O3 -fbounds-checks` | 55,400 |
| Direct `-O3` | 10,879 |
| LLVM `-O3` | 7,514 |
| wasm: Direct, without SIMD, LLVM with a larger stack | 3,325, 1,546 and 1,449 |

- No crash, no trap, no failed check of bounds, no run that does not end, and none that needs more than 3 GB.
- With one thread all are equal to C, but for one that shows the headers of AV1. One more was different and is repaired: side data of a stream whose decoder cannot be opened.
- With several threads FFmpeg's result for damaged VP9 and H.264 depends on how many there are.

**Memory and state.** 83 runs of the LLVM program under Valgrind lost nothing. One instance of `av.wasm` that ran 210 commands four times gave each time what a new one gives, with 26.9 MB from the first round on. The only global variable is the last error in `apps/web`, `apps/npm` and
`apps/player`.

**The package for pages**, packed (617 KB) and installed in an empty project: node and Chromium open, seek, play, pause and close files with its own decoder and with WebCodecs. The page was looked at in light and dark, wide and as a telephone, empty and with an error.

### Sizes of milestone 3

In bytes: `ffmpeg` 20,492,104 with `-O3`, 16,045,544 with `-O3 --backend=llvm`. `av.wasm` 11,806,980 (3,453,448 with gzip), without SIMD 11,082,611, from LLVM 13,014,832. These have everything.

`apps/player`, Direct with `-Os`, and the same with other lines in `LINKED`. None grows with the packages beside it:

| Module | Bytes | gzip | Before the merge |
| --- | -: | -: | -: |
| MP3: its demuxer, parser and `mp3float` alone | 286,722 | 137,479 | |
| MP3: all of `av_mpegaudio` and `av_audio_es_formats` | 462,730 | 198,552 | |
| **WebM with VP9 and Opus** | 834,307 | 321,222 | |
| **MP4 with HEVC** | 939,195 | 360,639 | |
| MP4 with HEVC and AAC | 1,426,435 | 576,253 | |
| MP4 with H.264 and AAC | 1,481,834 | 562,706 | 1,423,964 |
| MP4 demuxer alone | 467,113 | 197,339 | 437,143 |
| Matroska demuxer, FFV1 | 423,770 | 185,781 | 429,383 |
| `apps/player`: WAV demuxer, PCM decoders | 216,213 | 94,442 | 144,680 |
| `apps/npm/mp4.wasm` | 1,492,756 | 568,641 | 1,434,946 |

What grew did so by its own parts: groups of streams and more pictures of HEIF in the MP4 demuxer, and the options of the WAV demuxer, which bring the parser of options, with DVD, Blu-ray and other PCM decoders.

### Speed of milestone 3

Measured as in [milestone 2](#speed), with nothing else of the port running. C is without assembly and without vectors that the compiler could make.

| | C | Direct | LLVM | wasm, Direct | wasm, no SIMD | wasm, LLVM |
| --- | -: | -: | -: | -: | -: | -: |
| HEVC in MP4, 854x480, 10 s | 0.92 | 0.80 | 0.74 | 1.37 | 2.24 | 1.26 |
| VP9 in WebM, 854x480, 10 s | 1.30 | 1.12 | 0.92 | 1.93 | 2.50 | 1.77 |
| Opus in WebM, 7,800 packets | 0.75 | 0.35 | 0.29 | 0.68 | 0.71 | 0.69 |
| MP3, 6,500 frames | 0.43 | 0.22 | 0.18 | 0.52 | 0.55 | 0.49 |

### Silk 13080

The port of milestone 2 built with 12960, the same with 13080, and without the detours that 13080 makes unnecessary. x86-64 Linux, node 22.24.

| Module of `apps/player`, bytes and gzip | 12960 | 13080 | without the detours |
| --- | -: | -: | -: |
| WAV demuxer, PCM decoders | 175,762, 63,569 | 143,870, 58,231 | 144,680, 58,608 |
| MP4 demuxer alone | 506,139, 196,142 | 436,333, 185,535 | 437,143, 185,820 |
| **MP4 demuxer, H.264, AAC** | 1,580,211, 570,877 | 1,423,154, 541,804 | 1,423,964, 541,903 |
| Matroska demuxer, FFV1 | 493,241, 197,360 | 428,573, 187,985 | 429,383, 188,394 |
| `av.wasm` | 7,192,779 | 7,109,915 | 7,112,199 |

The last column is 810 bytes larger, since `rescale` divides 128 bits with a function of the compiler. `ffmpeg` with `-O3` has 11,126,720, 11,380,592 and 11,384,656 bytes.

Seconds of CPU time with one thread, the smallest of 5 runs in turn, 3 for wasm, on a machine that others used:

| | 12960 | 13080 | without the detours | wasm: 12960 | 13080 | without the detours |
| --- | -: | -: | -: | -: | -: | -: |
| H.264, 1280x720, 200 pictures | 1.41 | 1.22 | 1.24 | 2.07 | 1.88 | 1.83 |
| 80 s of AAC-LC | 0.09 | 0.09 | 0.09 | 0.33 | 0.32 | 0.34 |
| FFV1 with the range coder, 1280x720, 75 pictures | 2.73 | 2.74 | 2.63 | 4.07 | 4.27 | 3.97 |
| 75 of the first ones, scaled to 640x360 | 0.80 | 0.60 | 0.59 | 1.36 | 1.12 | 1.22 |

All gave the same output.

### The package for pages

node 22.24 and Chromium 159 on x86-64 Linux without a graphics card. This Chromium has H.264 and AAC in WebCodecs. The programs that made these comparisons are not in the repository, but for `browser_test.mjs`.
The reference is FFmpeg 9.1 in plain C with only the components of the port and `-threads 1`: with frame threads its result for the damaged pictures of `mov/empty_edit_5s.mp4` changes from run to run.

120 files of FATE with H.264 or AAC in MP4 or MOV, every picture, sample and time:

| | |
| --- | --- |
| Module's decoder, bytes in node | 119 equal. `audiomatch/tones_faac_16000_mono_aac_lc.m4a` has 9 samples that are -0 where FFmpeg has 0: FFmpeg is compiled with `-fno-signed-zeros`, which leaves that sign to the C compiler |
| Module's decoder in Chromium | URL with JSPI, URL with synchronous requests, and `Blob`: 17 of 17 files each; 25 of 25 more by URL |
| `auto`, pictures | all equal, also where WebCodecs gave up and the module went on |
| `auto`, times | equal but for the sound of `h264/unescaped_extradata.mp4`, where Chromium gives its first frame the time of a packet that made none |
| Sound of WebCodecs | at most 0.000019 from the module's. The order of the operations with floats is another |
| WebCodecs stopped by hand after 1, 37 and 200 frames | pictures and times equal. The noise of SBR and PS starts again with a new decoder, at most 0.0008 in the files compared |

- **Seeks**: 30 places in each of 9 files with both decoders, before the start, behind the end and 20 at once among them: no wrong time or picture. Sound differs after a seek by the state of the noise generator of AAC, 61 to 127 dB
  below the sound, as it does in FFmpeg, whose `flush` keeps that state too.
- **Damaged files**: 160 files with changed bytes, cuts and wrong sizes. 158 are equal to FFmpeg in node. In the two others the pictures are equal, and `ffmpeg` changes times that go backwards when it writes them. In Chromium none hung.
  Pictures differ where WebCodecs hides an error in its own way, and after a change of decoder in a file whose times go backwards some are left out: 53 of 151 came in the worst one.
- **Colours**: the module's pictures on the canvas are within 1 of FFmpeg's RGB for BT.601, 709 and 2020, both ranges, 10 bits, 4:2:2, 4:4:4, gray and RGB. Pictures of WebCodecs are turned into RGB by the browser, with a mean difference of 0.9 to
  2.3 and up to 11 in blue.
- **Reading**: of 77.8 MB, opening and the first picture take 4 requests and 983,040 bytes, a seek to the middle 7 requests and 1,103,556 bytes in all, and 6 requests and 652,811 bytes to open the same file with its index at the end.
- **Memory**, of all processes of Chromium: six rounds over ten minutes of 640x360, 90,000 pictures, stay between 547 and 556 MB from the third round on with WebCodecs, and near 525 MB with the module. 300 times open, read and close end where they started,
  at 249 to 262 MB, with no worker left.
- **Speed**: ten minutes of 640x360 with sound in 9.5 s with WebCodecs and 32 s with the module, both with every picture given to the page.
- **Playing**: the sound that comes out is the decoded one without a gap, and pictures are shown 0.7 to 22 ms after their time in it. 1280x720 at 25 pictures a second plays with the module without a late picture. A decoder made slow by hand
  (80 ms a picture) falls up to 3.5 s behind, then goes on from a later key frame; the sound never waits.
- `mp4.wasm` has 1,434,946 bytes, 547,988 with gzip, and the JavaScript 86 KB before it is made smaller. The packed file was used from an empty project in node, in a page, and through a build of Vite 8; its types pass `tsc --strict`.
- Not tried: Firefox and Safari, a telephone, a graphics card, and HEVC and VP8 through WebCodecs.

## Results of milestone 2

MP4, MOV, Matroska, WebM, H.264, AAC, pictures, the scaler and the resampler together, by somebody who had not written them. Compiler 12960-7ebb5c2885fd, x86-64 Linux, node 22.24, Chrome 159. The reference for whole files is FFmpeg
9.1 in plain C with only the components of the port, so that both look for the same formats.

| Check | Result |
| --- | --- |
| `silk test` with `-O0`, with `-O3 --no-cache`, with `--backend=llvm --leak-check --no-cache` | 39 in `av_native`, 37 in `av_all_gpl`, 76 in `conformance`, no failure, no leak |
| FATE: native `-O0`, Direct `-O3`, LLVM `-O3`; wasm from Direct, and without SIMD | 973 of 977 for each of the five |
| FATE: wasm from LLVM | 893 of 977. 80 more fail since its stack is too small ([`wasm_llvm_stack`](COMPILER.md)). With a stack of 1 MiB, put into the finished module, 973 |
| `test.mjs` for the three modules and `player.wasm`, `browser_test.mjs` | 38 samples for each of the three; 4 of 4 in a worker and 4 of 4 with JSPI |
| A module for MP4, H.264 and AAC in Chrome, in a worker and with JSPI | 5 files, all pictures and all sound as from FFmpeg |

**The 4 cases that fail:** `mov-mp4-iamf-stereo`, `-5_1_4` and `-ambisonic_1` give groups of streams on the command line (`-/stream_group`), and `ffmpeg-bsf-input` copies raw HEVC, whose size only the parser of HEVC knows.

**The 778 cases that do not run**, of 1,755, need a component that is not here. 429 of them need only one: the decoder of VP9 225, the filter `trim` for packets 47, the decoders of HEVC 23, VP8 20, PGMYUV 20, Opus 19 and WebP 8, the demuxers of
MPEG-TS 8, MP3 8 and raw PCM 7, `lavfi` as an input 7, the filter `side_data` for packets 5, and 18 others 32.

**Whole files**, success and all of the output, on Direct `-O3`. Each file was decoded, copied, sought, and copied into other containers, scaled and resampled where it has pictures or sound, and shown with `ffprobe`. No run is left out:

| Files | Compared | Equal | Fail in both | Different |
| --- | -: | -: | -: | -: |
| 119 made with many settings of x264, of the AAC encoder and of the muxers | 2,169 | 2,102 | 65 | 2 |
| MP4, MOV and HEIF of FATE | 2,738 | 2,608 | 106 | 24 |
| Matroska and WebM of FATE | 1,922 | 1,653 | 268 | 1 |
| Raw H.264, AAC in ADTS and LATM, WAV, FLAC | 3,911 | 3,772 | 139 | 0 |
| Pictures and sequences | 476 | 424 | 52 | 0 |
| The first row again with 3 frame threads and with 4 slice threads, without what has no pictures | 2,380 | 2,337 | 32 | 11 |

Most that fail in both need a decoder that is not here, such as VP9. The 38 that differ:

- 21 copies from HEIF and AVIF files with tiles, and 2 of files with text subtitles: here the reference is what misses a component, `xstack` and the encoders of text. The port gives what a complete FFmpeg gives.
- 3 where FFmpeg gives another result from run to run.
- 1: `ffprobe -show_packets` cannot show the metadata of HDR10+ yet, and says so.
- 11: `ffprobe -show_frames` with 3 frame threads. The port has none there. FFmpeg gives the pictures of a file later then, so the lines of two streams are mixed in another order. With one raw H.264 file, `CVSE2_Sony_B.jsv`, it also calls some
  pictures interlaced that it does not with one thread.

Parts of these sets ran on LLVM `-O3` (3,960) and in `av.wasm` (637), with nothing else different. Before this, the same sets ran against a complete FFmpeg. There the parsers and decoders that are missing here explain differences, and hid
that `ffprobe -show_streams` failed for every file with VP9, AV1 or HEVC in an `hvc1` track. So use a reference that has the same components.

**Damaged files.** The files above with bytes changed, taken out, doubled or cut off, and files of random bytes, through decoders, parsers, demuxers, bitstream filters, muxers, the scaler and `ffprobe`:

| Build | Runs |
| --- | -: |
| Direct `-O3 -fbounds-checks` | 82,572 |
| Direct `-O3` | 17,389 |
| LLVM `-O3` | 13,993 |
| wasm: Direct, without SIMD, LLVM with a larger stack | 3,806, 1,639 and 2,707 |

- No crash, no trap, no failed check of bounds, no run that does not end.
- 73,033 of the runs were compared with FFmpeg with the same components and one thread. In 60 FFmpeg gives another result from run to run. In 10 the port was wrong, and is repaired. In 4 an H.264 file is cut off, and FFmpeg reads behind the last unit
  of the packet, in what an earlier packet left in its buffer: with that memory set to 0 it gives what the port gives. In one FFmpeg crashes (`aac_adtstoasc`), and in one it writes a broken MOV to a pipe without a word, where the port ends with an error.
- H.264 with several threads is not compared on damaged files. FFmpeg's result depends on the number of threads and changes from run to run.

**Memory and state.** 47 runs of the LLVM program under Valgrind lost nothing. One instance of `av.wasm` that ran 210 commands four times gave each time what a new one gives, and its memory stayed at 8.8 MB from the second round on; 1,260 players
on good and damaged files stayed at 8.3 MB. The only global variable is the last error in `apps/web` and `apps/player`.

### Sizes

In bytes: `ffmpeg` 11,126,720 with `-O3`, 8,841,664 with `-O3 --backend=llvm`. `av.wasm` 7,192,779 (2,097,154 with gzip), without SIMD 7,105,449, from LLVM 7,839,323. These have everything.

`apps/player`, Direct with `-Os`, and the same with other lines in `LINKED`:

| Module | Bytes | gzip |
| --- | -: | -: |
| WAV demuxer, PCM decoders | 175,762 | 63,569 |
| MP4 demuxer alone | 506,139 | 196,142 |
| MP4 demuxer, H.264 | 1,040,132 | 343,340 |
| MP4 demuxer, AAC | 1,059,180 | 430,518 |
| **MP4 demuxer, H.264, AAC** | 1,580,211 | 570,877 |
| Matroska demuxer, H.264, AAC | 1,445,347 | 515,616 |
| all formats of pictures, PNG with GIF | 517,828 | 204,714 |
| all formats of pictures, PNG with GIF, JPEG | 602,929 | 236,002 |
| ADTS, LOAS and FLAC demuxers, AAC | 932,351 | 388,531 |

By the names in modules from LLVM, each holds what it lists and what that needs. Two things are larger than they have to be: the FLAC demuxer brings the FLAC decoder, and `h264_qpel` has 480 functions with 405 KB, one set for each depth.

### Speed

Seconds of CPU time with one thread, the smallest of 7 runs in turn with the others, 3 for wasm, on a Xeon at 2.3 GHz that other programs used, too. The output is `framecrc`. C is without assembly and without vectors that the compiler could make, as
FFmpeg builds it. Wasm ran in node, and its times have the start, about 0.15 s.

| | C | Direct | LLVM | wasm, Direct | wasm, no SIMD | wasm, LLVM |
| --- | -: | -: | -: | -: | -: | -: |
| H.264, 1280x720, 200 pictures, CABAC, 4 Mbit/s | 1.33 | 1.41 | 1.19 | 2.13 | 2.78 | 1.88 |
| the same with CAVLC and no B pictures | 0.85 | 1.07 | 0.83 | 1.53 | 1.72 | 1.41 |
| 12 s of a film, 854x480, H.264 and AAC in MP4 | 0.56 | 0.64 | 0.52 | 1.05 | 1.12 | 0.97 |
| 80 s of AAC-LC, 128 kbit/s | 0.11 | 0.09 | 0.07 | 0.31 | 0.31 | 0.36 |
| the first one copied | 0.06 | 0.04 | 0.04 | 0.18 | 0.17 | 0.19 |
| 4 s of the first one, scaled to 640x360 | 1.23 | 1.12 | 0.92 | 1.72 | 1.72 | fails, too little stack |

## Results of the base of milestone 2

The interfaces of milestone 1 with groups of streams, tags of ID3, coded sizes, lists as options, dates, headers of the RIFF family, and players of pictures. Compiler 12960-7ebb5c2885fd, x86-64 Linux, node 22.24, Chrome 159.

| Check | Result |
| --- | --- |
| `silk test` with `-O0`, with `-O3 --no-cache`, with `--backend=llvm --leak-check --no-cache` | 39 in `av_native`, 37 in `av_all_gpl`, 71 in `conformance`, no failure |
| FATE: native `-O0`, Direct `-O3` and LLVM `-O3`; wasm from Direct, without SIMD, from LLVM | 69 of 69 for each of the six |
| `test.mjs` for the three modules and `player.wasm`, `browser_test.mjs` | 38 samples for each of the three; 4 of 4 in a worker and 4 of 4 with JSPI |

**Whole files**, exit code and all of the output, against FFmpeg with only the components of the port and `aresample`, on 241 files: 104 made by FFmpeg for this, 93 with FFV1 from milestone 1, and samples of FATE. "Damaged" is the same
files with bytes changed, taken out, doubled or cut off. The port ran on Direct `-O3 -fbounds-checks` and no check stopped it. For the last column its pools of buffers were off and FFmpeg's were cleared, so that both show zeros
where nothing was decoded; without that, another 117 of the first 20,000 differ.

| What | Compared | Different |
| --- | -: | --- |
| `ffmpeg`, good files, 21 commands each | 5,061, of which 3,348 succeed in C | 469, all of them runs that fail in both |
| `ffmpeg`, damaged | 60,000, of which 21,341 succeed in C | 3,059: 3,025 fail in both, 32 have float samples that do not fit, and in 2 the order of the packets of two streams changes from run to run in FFmpeg |
| `ffprobe`, good and damaged | 964 and 12,000 | 8 and 85, private data of codecs that are not ported |
| The seek program, good and damaged | 482 and 6,000 | 0 |

- Runs that fail in both differ in two ways that are meant: a missing component has a code of its own (8), and a file is only made with the first packet, where FFmpeg leaves an empty one or a header.
- Against the port of milestone 1, on 36,000 of the damaged files and all good ones, the only change is that FLAC is copied into WAV, as FFmpeg does. `ffprobe` differs in 3 of 6,000: it goes on after side data of a frame that it cannot show.
- Direct `-O0`, `-O3` and LLVM `-O3` agree on 8,000 damaged files, the wasm module from Direct on 1,900 and the two others on 400.
- **Players**: 524 files, most of them damaged, gave the same pictures, sound and times in the three modules of `apps/web`, and 3,188 WAV files the same in `av.wasm` and `player.wasm`. No panic.

**Parts against the C functions**, each a small C program linked with FFmpeg's libraries, on random input:

| What | Compared | Different |
| --- | -: | --- |
| Tags of ID3v2, versions 2 to 4, whole and damaged, in FLAC and WAV, through `ffprobe` | 5,800 files | 0, without what needs a decoder of PNG, JPEG or GIF |
| Timecodes | 3,000,000 | 0 |
| Dates, read and written | 3,000,000 and 2,000,000 | 0, in UTC |
| `ff_put_wav_header`, `ff_put_bmp_header` | 2,000,000 and 1,000,000 | 0 |
| `ff_convert_lang_to`, `ff_mov_iso639_to_lang`, `ff_mov_lang_to_iso639` | all codes of up to 3 letters, all 16-bit numbers | 0 |
| `ff_reshuffle_raw_rgb`, `ff_get_packet_palette` | 300,000 | 0 |
| Groups of streams in `ffprobe`: two files with IAMF, one HEIC, one with two layers of Dolby Vision | 4 files, up to 6 formats of text | what a decoder would add |

### Sizes of the base

With `--no-cache`, in bytes: `ffmpeg` 2,856,296 with `-O3`, 2,341,792 with `-O3 --backend=llvm`. `av.wasm` 1,565,444 (530,964 with gzip), without SIMD 1,544,624, from LLVM 1,754,728 (587,095). These have everything.
In milestone 1, on compiler 12510: 2,696,288, 2,242,008, 1,415,588, 1,411,440 and 1,637,245.

`apps/player`, Direct with `-Os`, and the same with other lines in `LINKED`:

| Module | Bytes | gzip | In milestone 1, `-O3` | gzip |
| --- | -: | -: | -: | -: |
| WAV demuxer, PCM decoders | 170,625 | 62,317 | 234,611 | 89,497 |
| the same without `findStreamInfo` | 155,276 | 56,125 | | |
| Matroska demuxer, FLAC decoder | 438,269 | 179,163 | 504,054 | 199,499 |
| Matroska demuxer, FFV1 decoder | 485,883 | 195,748 | 548,852 | 211,593 |
| Matroska demuxer, both | 515,659 | 206,607 | 577,700 | 222,280 |
| all five | 540,829 | 216,319 | | |

Compiler 12960 alone would have made the first one of milestone 1 larger, 258,488 bytes, or 221,356 with `-Os`. What made it smaller, and keeps it small, is in [section 4 of ARCHITECTURE.md](ARCHITECTURE.md#what-keeps-a-module-small).

What is in the first one, by the names in a module from LLVM, which has 176,751 bytes of code and 12,472 of data:

| Part | Bytes |
| --- | -: |
| Functions that free a value, 71 of them, most of them copies of others ([`duplicate_drops`](COMPILER.md#22-size-of-programs)) | 24,046 |
| `av_demux`: `Demuxing` 17,329, `findStreamInfo` 10,629, times 5,897, seek 5,186, probing and finding a format 4,706, durations 2,401, tracks 1,614 | 47,762 |
| `av_codec.Decoding` | 10,452 |
| WAV 9,975, `av_riff` 5,819, PCM 5,041 | 20,835 |
| `av_resample`, the change to float samples | 8,111 |
| `Dictionary` 5,171, properties of frames 4,482, side data 6,515, the reader 3,743, the index 3,036 | 22,947 |
| Instances of `Vec` | 5,072 |
| `Player`, with its times and the page's side | 9,466 |
| The heap | 3,582 |

## Results of the scaler, the resampler and their filters

`av_scale`, the rest of `av_resample`, and `scale`, `scale2ref`, `aresample`, `pan`, `volume`, `channelmap`, `channelsplit`, `join`, `amerge` and `amix`. Compiler 12960-7ebb5c2885fd. The C code is FFmpeg 9.1 without assembly.

**FATE**: 422 of 422 cases that can run, native and in `av.wasm`. No case lacks only one of these filters any more.

**Against the C functions**, with random formats, sizes, options and content, by small C programs linked with FFmpeg's libraries:

| What | Compared | Different |
| --- | -: | --- |
| `swr_convert` with all formats, layouts, engines of dither, rates, maps and compensation | 24,000 calls of a program with several steps each | 0, and 306 where C stops itself |
| `sws_scale`, all formats and algorithms, with ranges, matrices, dither, blending, gamma, places of chroma | more than 200,000 pictures | 0 but what [`lib.silk`](../packages/core/scale/src/lib.silk) lists |
| `sws_scale_frame` with colors, primaries, transfers, intents and fields | 60,000 pictures | the same. C stops itself for 163 |
| The same where every pair needs a table in three dimensions | 258 | 0, and 3 where C stops itself. C needs about 2.5 seconds for a table, the port 4 |
| Random graphs with `scale` and `scale2ref`, pictures that change their size, through the command line | 1,830, of which 1,456 succeed in C | 0 with one thread for each graph in C. With more threads C gives another picture for 7 of 300, see `lib.silk` |
| The same in `av.wasm` | 150 | 0 |
| Damaged Matroska with `-s`, `-pix_fmt`, `-ar`, `-ac` and filters | 600 | 0, and 17 where C changes from run to run, since FFV1 shows what was in the memory |

**Speed**, one thread, milliseconds of processor time for a picture, the best of many runs on a machine with other work, so take a fifth as noise:

| Conversion | C, gcc 13 | Direct `-O3` | LLVM `-O3` |
| --- | -: | -: | -: |
| yuv420p to rgb24, 1920x1080 | 1.52 | 2.76 (1.82) | 2.61 (1.72) |
| yuv420p to bgra | 1.43 | 2.20 (1.54) | 2.09 (1.46) |
| rgb24 to yuv420p | 13.08 | 10.99 (0.84) | 8.03 (0.61) |
| bgra to yuv420p | 14.18 | 14.81 (1.04) | 10.95 (0.77) |
| nv12 to yuv420p | 0.27 | 0.61 (2.26) | 0.50 (1.85) |
| yuv420p10le to yuv420p, with dither | 1.91 | 4.50 (2.36) | 3.86 (2.02) |
| yuv444p to yuv420p | 16.04 | 13.22 (0.82) | 10.56 (0.66) |
| yuv420p to 1280x720, bicubic | 10.83 | 10.42 (0.96) | 9.78 (0.90) |
| yuv420p from 1280x720 to 1920x1080, bilinear | 7.48 | 9.24 (1.24) | 7.91 (1.06) |
| yuv420p to rgb24 and 1280x720, bicubic | 11.30 | 11.86 (1.05) | 11.35 (1.00) |

Neither side has vector code of its own, but GCC turns simple loops into it, which is where C is ahead.

In WebAssembly, the resampler in double precision (`tsf=dblp`) differs from glibc in the last bit of some samples, since `sin` does: 832 of 28,800 in one case, by 1.1e-16. All other kinds of samples and all pictures were the same.

## Results of the filters and the command line of milestone 3

Compiler 13080-67ce11dc902f, x86-64 Linux. The reference is all of FFmpeg 9.1 in plain C, and for the whole files one with only the components of the port.

| Check | Cases | Not equal |
| --- | --- | --- |
| Random graphs with the new filters, their options and `enable`: 7 generators over small sizes, pixel and sample formats, and several inputs | 3,320 | 23, of which 14 are crashes of C: `rgbtestsrc` in formats with 4 and 5 bits, and `enable` with a text that is no expression |
| `sendcmd`, `asendcmd` and commands between filters | 250 | 7 |
| `atempo`: formats, rates, layouts, tempos from 0.5 to 100, commands | 239 | none where C succeeds. It stops at assertions, and leaves an empty file when it fails |
| `movie`, `amovie` | 39 | 1, a HEIC file without the decoder of HEVC |
| Ten bitstream filters against the C functions, on random and damaged packets | 16,000 | 0 |
| `trim`, `side_data`, `dts2pts` for H.264: 188 files of the conformance suite, 26 in MP4 and Matroska, 450 damaged | 724 | 13 damaged ones, and 2 with HEVC |
| IAMF: demuxer, muxer, and the track in MP4, also damaged | 855 | 1 |
| Groups of streams and stream specifiers | 515 | 1 |
| Random command lines: several outputs, `-t`, `-to`, `-ss`, `-shortest`, `-aspect`, `-force_key_frames`, `-fpsmax`, `-apad`, `-disposition` and 40 others | 118 | 0, after the mistakes that 420 others found were corrected |
| Two passes with FFV1, attachments, `-stats_enc_*` | 28 | 4, where C leaves an empty file when it fails |
| Pictures of several streams from HEIF and AVIF: 32 files of FATE and 221 made ones, with the decoders of HEVC and AV1 of other branches | 253 | 0 |
| Whole files: 1,114 samples of FATE below 6 MB, each decoded, copied, seeked with filters, through a graph with `-shortest`, and to two outputs | 5,570 | 183: 175 are the copy of raw HEVC, whose parser only the reference had, 4 a damaged MP4 file that also changes in C with threads, 3 a file with a cover, see [below](#known-differences), and 1 a defect of the frame threads of H.264 that is corrected now |
| H.264 with 2 to 4 threads against one thread: 188 files, 10 runs each | 1,880 | 0 |
| Damaged files through the new filters, bitstream filters, muxers and outputs, and random graphs, with `-O3 -fbounds-checks` | 16,004 | no panic, crash or endless loop |
| FATE, native and in `av.wasm` | 1,147 | 2 in both: `ffmpeg-print-graphs-compact` needs `-print_graphs_file`, and `ffmpeg-bsf-input` the parser of HEVC |

## Results of milestone 1

The packages of the sections above and Matroska, merged. Compiler 12510-3a453827c733, x86-64 Linux, node 22.24, Chrome 159.

| Check | Result |
| --- | --- |
| `silk test` with `-O0`, with `-O3 --no-cache`, with `--backend=llvm --leak-check --no-cache` | 38 in `av_native`, 36 in `av_all_gpl`, 70 in `conformance`, no failure |
| FATE: native `-O0`, Direct `-O3` and LLVM `-O3`; wasm from Direct, without SIMD, from LLVM | 69 of 69 for each of the six |
| `test.mjs` for the three modules, `browser_test.mjs` | 38 samples each; 4 of 4 in a worker and 4 of 4 with JSPI |
| `tools/facades.py` | 20 packages, no error |

**1,686 of the 1,755 FATE cases do not run**, since they need a component that is not ported. For 617 it is only one: 324 `aresample`, 216 the decoder of VP9, 19 `scale`, 10 `pan`, 8 the demuxer of MP4, 7 that of MP3, 33 others.
What is ported has cases that wait as well: 19 need the muxer of Matroska, `matroska-xiph-lacing` and `mkv-1242` need the parsers of Vorbis and H.264, and **no case with FFV1 runs**: they need AVI and `scale`.
So FFV1 in Matroska is judged by the comparison below.

### Compared with the reference program

Exit code and all of the output, on Direct `-O3`. The reference is FFmpeg with only the components of the port and `aresample`, so that both take the same demuxer. Files were made by FFmpeg: Matroska with 1 to 4 streams of FFV1 in all its formats, versions, coders and
slices, FLAC, PCM and raw video, from 1x1 to 216x150 pixels, with small clusters, room for an index in front, shifted times and tags; and 389 Matroska and WebM files that were there already.

| What | Compared | Different |
| --- | -: | --- |
| Good files: decoding, copying, seeking, filters, encoding to FFV1, FLAC, PCM and WAV | 17,055, of which 14,010 succeed in C | 1, `pad`, see [below](#known-differences) |
| Random graphs of sources, with `overlay` and `pad` | 6,500, of which 3,181 succeed in C | 36. 30 ask for a sample rate that nothing converts to: both refuse, with other codes. 5 show the memory of `nullsrc`, and one is `pad`, see [below](#known-differences). FFmpeg had one thread for each graph |
| Raw video of random bytes; `-bsf noise` on good files | 5,500, of which 3,845 succeed in C | 2. One fails in both, with another code. In the other, FFmpeg changes from run to run |
| `ffprobe`, all sections | 2,424 | 0 |
| The seek program | 808 | 0 |

### Damaged files

21,500 files made from these and from FLAC and WAV files, with changed bytes and numbers, parts taken out or doubled, and cut off. Each was decoded or copied once, and 2,400 of them were given to seven more commands each. FFmpeg's decoder got frames with zeros in them for this, since it shows what was in the memory where a slice is missing, and the port got new memory for each frame.

| What | Compared | Different |
| --- | -: | --- |
| Decoding or copying | 21,500 | 52: 46 float samples that do not fit, 5 with more than 64 channels and no frame, 1 with an unknown number for the matrix of colors |
| The same with filters, encoders and seeks | 16,800 | 21: float samples, and `pad` |
| `ffprobe` | 6,000 | 58, where the damage turns a codec into one that is not ported, and its private data cannot be shown |
| The seek program | 5,000 | 0 |

- None crashed, stopped at a bounds check at `-O0`, or was stopped by the limit of 30 seconds. In 12,000 runs none needed more than 32 MB, which is where the measurement begins; FFmpeg needed up to 90 MB.
- **All builds of the port agree.** On 66,230 of these command lines, good and damaged, `-O0`, Direct `-O3` and LLVM `-O3` gave the same exit code and the same bytes. So did the three wasm modules on 7,000 of them, picked at random, with at
  most 28 MB of memory. An earlier build of the same day had also run all 12,500 of the first damaged files on the three modules, without a difference to `-O0`.
- Valgrind, LLVM `-O3`, 240 runs: no memory is left at the end, and no error but one false one, in the search for a byte of the standard library, which reads whole vectors.
- One wasm instance that ran 603 commands four times gave the same as a new one for each, and its memory did not grow. Neither did it for 1,776 players that were opened and closed, most of them on damaged files.
- There are no variables that outlive a call outside of `packages/native`, `packages/wasm` and `apps`.

The comparison found these mistakes, all repaired: the parser of FFV1 gave up after damaged extradata, ID3 tags in front of a file were not skipped, a decoder that did not open left its channel layout, a seek behind the end was no error, an encoder
kept a shape of pixels that cannot be, sound without frames had a wrong time base, FFV1 took full-range pictures, and `format=pal8` had another palette.

## Results of the first version

Compiler 12363-952ecb15c3dd, x86-64 Linux, node 22.24, Chrome 159, December 2026. The build, `silk test` and `test.mjs` were run again on 12510-3a453827c733, with the same counts.

```text
$ silk build -j 2
Built web:build  177 modules
Built ffmpeg:build  201 modules
Finished 2/2 jobs

$ silk test -j 2
av_all_gpl   13 passed, 0 failed
av_native    15 passed, 0 failed
conformance  19 passed, 0 failed
Finished 3/3 jobs

$ node apps/web/test.mjs apps/web/out/av.wasm
38 samples decoded and copied, written, played and sought; 1536 KiB of memory

$ node apps/web/browser_test.mjs
worker: 4 of 4 the same
page, JSPI: 4 of 4 the same

$ sh tools/oracle/run.sh                                  # and with --wasm for each of the three modules
{'pass': 5, 'skip': 4}
```

- The output of `silk test` is shortened here. The first two programs repeat the 13 tests of `av_core`. All three passed with `-O3 --no-cache`, on Direct and with `--backend=llvm --leak-check`.
- `cd apps/web && silk build --target web_scalar` makes the module without SIMD, `--target web_llvm` the one from LLVM. `test.mjs` gives the same line for them, but for the memory.
- Of the five FATE cases that pass, three use the port: `acodec-pcm-alaw`, `acodec-pcm-mulaw`, `acodec-pcm-s16le`. The other two run only `ffprobe`, for which the runner takes the reference program until the port has one.
  The four that are skipped need the seek program, which came later.
- Direct comparison with the reference program, `framecrc` of decoded and of copied packets: all 38 samples are equal, 76 of 76.
- Damaged and odd files: see [Fuzzing](#fuzzing).

Sizes in bytes, from builds with `--no-cache`: `ffmpeg` 345,088 with `-O3`, 270,136 with `-O3 --backend=llvm`. `av.wasm` 166,229 (44,513 with gzip), without SIMD 165,329, from LLVM 194,385.

## Results of the interfaces of milestone 1

Compiler 12510-3a453827c733, x86-64 Linux. Tests: 34 in `av_all_gpl`, 36 in `av_native`, 49 in `conformance`, with `-O0`, with `-O3 --no-cache`, and with `--backend=llvm --leak-check --no-cache`. FATE is as above, native and wasm.
`test.mjs` passed for all three modules.

The drivers were compared with the C functions, in programs outside of this repository that link FFmpeg's objects and give both sides the same random numbers:

| Driver | Compared | Different |
| --- | --- | --- |
| Demuxing with parsers, stream information, decoders and seeks: `avformat_open_input` to `av_seek_frame` | 56,500 files in memory with toy formats | 0 |
| Parsers: `av_parser_parse2` with toy parsers | 39,117 lines of output | 0 |
| Muxing: `avformat_init_output` to `av_write_trailer` | 36,000 streams of packets | 0 |
| Graphs: formats and converters | 33,000 | 2, where C takes a text that it never set as options of `scale` |
| Graphs: running, with several inputs and outputs | 59,000 | 0 |
| Text of graphs | 60,000 | 0 |
| Times of the command line: `ts_fixup`, `audio_ts_process`, `video_frame_process`, `video_sync_process`, `mux_fixup_ts` | 56,000 sequences | 0 |
| Options, expressions, sizes, rates, times, colors, layouts | 123,704 texts | 6, layouts for ambisonics, which are not ported |

What was not compared: filters that a muxer asks for with `check`, and filters that are off for a while (`enable`). They only have tests.

`tests/conformance/src/drivers_test.silk` has all drivers in one path, with and without threads. Its two codecs were also run on 3,000 damaged files, `-O0`, with one thread and with four: no crash and the same frames and errors. Two files were
different in the order of sound and pictures, where they lie more than 10 seconds apart and the muxer stops waiting. Without that limit all 3,000 are the same. The order depends on the number of threads and not on luck.

550 damaged WAV files, made from the 38 samples with seeds 1 and 2, were each decoded, copied and written to four outputs, 6,600 comparisons: 6,284 the same. The others are files in codecs that are not ported or that FFmpeg
reads as another format, and float samples that do not fit (see [Known differences](#known-differences)).

Sizes with `--no-cache`: `ffmpeg` 851,544 with `-O3`, 655,128 with `-O3 --backend=llvm`. `av.wasm` 415,872 (132,694 with gzip), without SIMD 414,876, from LLVM 482,119. They are 2.5 times those of the first version: the drivers do for WAV
all that they do for any format.

## Results of core after its packages were merged

Same compiler and machine. `silk test`: 36 in `av_all_gpl`, 38 in `av_native`, 63 in `conformance`, with `-O0`, with `-O3 --no-cache`, with `--backend=llvm --leak-check --no-cache` and with `--backend=llvm -O3 --no-cache`. FATE is as above
for the native program with `-O0` and `-O3`, and for the wasm module from Direct `-O0` and `-O3`, without SIMD, and from LLVM. `test.mjs` passed for these four. `tools/facades.py`: 13 packages, no error. `browser_test.mjs`: 4 of 4 in a worker and 4 of 4 with JSPI.

The packages were compared with the C functions again after names and types had changed, in programs outside of this repository. Nothing was different, on Direct `-O0` and `-O3` and on LLVM `-O3`:

| Package | Compared, for each of the three |
| --- | --- |
| `av_bits` | 1,601,335 reads, 46,883 writes, 285,508 operations on bytes, 782,348 symbols of the range coder, 835,047 of CABAC, 623 tables of codes, 9,377,491 bytes of LZW, 60,000 rounds of LZF and Snappy |
| `av_hash` | 49,501 results of hashes, checksums, base64, LZO and ciphers |
| `av_tx` | 18,180 transforms of 1 to 300 numbers in `f32`, `f64` and `i32`, each run twice |
| `av_dsp` | 400 random calls for each of 42 kinds of functions, 1,500 for error concealment |
| `av_dsp`, vectors of sound | 99,993 calls with 14,326,565 numbers; NaN only as NaN, whatever its bits |
| `av_core`, `common.silk` and rounding | 239,374,192 results, not with `-O0` |

On wasm, both backends: the checksums of the tests of `av_hash` and `av_tx` (with `sin` and `cos` from JavaScript), ten groups of readers and writers of `av_bits`, and calls of `av_dsp` that were recorded natively gave the same.

## Results of H.264

Compiler and machine as above. All 187 FATE cases with raw H.264 pass, native, on wasm from Direct and on wasm from LLVM. Beside them both sides decoded files in programs outside of this repository, and the samples, times and properties of each
picture were compared:

| Compared | Different |
| --- | --- |
| The 188 raw files of the FATE suite with one thread, with 4 frame threads and with 4 slice threads | 0 |
| 80 of them with each value of `-skip_loop_filter` and `-skip_frame` | 0 |
| 1,370 damaged copies with one thread, checked for bounds | 0 |
| 216 damaged copies with each of 13 other settings of `-flags`, `-err_detect`, `-ec` and `-skip_frame` | 7, all without concealment, see below |
| Film grain put into 8 files, 6 seeds each, and 3 damaged copies of each | 0 |
| The packets of the demuxer and the parser, 752 runs | 0 |
| 25 kinds of kernels, 3,000 random calls each | 0 |

- The 7: with `-ec 0` a macroblock that begins behind the end of a damaged slice shows what the bytes behind it say. C read on in its buffer, the port stopped. Since milestone 2 it reads on as well.
- A damaged file with frame threads is not compared: C itself gives other pictures from run to run.

## Results of the first filters, the seek program and ffprobe

Compiler and machine as above. `silk test`: 36 in `av_all_gpl`, 38 in `av_native`, 69 in `conformance`, with the same options. FATE: `{'pass': 38}`, native and wasm. The 75 cases of tier `0f` and the ten that came with them
pass on the reference build; those that also need a component which is not ported do not run on the port yet.

Random command lines were given to the programs of both sides, outside of this repository. Compared are the exit code and all of the output:

| Program | Compared | Different |
| --- | --- | --- |
| `ffmpeg`, up to three inputs, `-vf`, `-af`, `-filter_complex`, `-c copy`, `-ss`, `-t`, `-to`, `-r`, `-itsoffset`, `-shortest`, `-fps_mode` | 3,800 command lines, about 2,855 of them good in C | none. For 24 the result of C changes from run to run, and the port has one of its results |
| `ffmpeg` with damaged WAV files | 1,500 | 10 by floats that do not fit, one by the parser of AAC. Files of codecs that are not ported are not counted |

## Results of FFV1 and FLAC

All were compared with the C functions in programs outside of this repository, on Direct `-O0` and `-O3` and on LLVM `-O3`. Damaged files have changed bytes, each seed others.

| What | Compared, for each of the three | Different |
| --- | --- | --- |
| FFV1 decoder: 296 files with all formats, coders and versions 0 to 4 | each as it is and with 60 seeds of damage, 20 of them also with 4 threads | 2 seeds, where C uses a value that it never set |
| FFV1 decoder: 154 files whose slices begin in the middle of a chroma sample | as they are, 25 seeds with 1 thread and with 4 | 0 |
| FFV1 encoder: random formats, sizes, options, slices and content; extradata, packets, times, key frames | 5,677 with `-O0`, 21,990 on Direct, 21,994 on LLVM, 5,649 with 4 threads | 0 |
| FLAC decoder: 57 files | as they are and with 150 seeds | 0 |
| FLAC encoder | 6,000, 6,000 and 15,000 random inputs | 0 where C does not crash |
| FLAC demuxer, 35 files with random reads and seeks | 600, 1,000 and 1,000 for each file | only seeks in a pipe, which C computes with a negative size |
| FLAC muxer, comments, the filter `noise` | 14,000, 20,000 and 20,000 | 0 |

- C reads memory that it did not set in damaged files with `remap`. It was compared with an allocator that fills memory with zeros.
- About 1 of 100 random settings of the FFV1 encoder crash C, and as many are refused by the port only. `packages/codecs/ffv1/src/lib.silk` says which.
- Wasm from Direct, without SIMD and from LLVM gave the checksums of the native program for these FFV1 and FLAC files with 6 seeds of damage and for 4,000 random inputs of the FFV1 encoder.
- FATE has no case for FFV1 that runs. The encoder's packets are checked in `packages/codecs/ffv1/src/reference_test.silk` instead, with sums from `tools/reference/ffv1.c`.

### Speed of decoding whole files

Milliseconds of CPU time for each picture, one thread, the smallest of 9 runs in turn with the others. Machine: Xeon at 2.3 GHz with 4 cores that other programs used, too. C is the reference build without assembly, by gcc 13.3 `-O3` and by clang 18 `-O3`.
FFV1 has version 3 with 4 slices and 1920x1080 pixels, except `small`, 854x480.

| File | C, gcc | C, clang | LLVM | Direct | LLVM / gcc | LLVM / clang | Direct / gcc |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 8 bits, 4:2:0, Rice | 42.01 | 38.08 | 28.87 | 34.55 | 0.69 | 0.76 | 0.82 |
| the same, range coder | 46.36 | 46.37 | 36.96 | 41.68 | 0.80 | 0.80 | 0.90 |
| the same, large contexts | 49.59 | 49.05 | 42.03 | 46.99 | 0.85 | 0.86 | 0.95 |
| 10 bits, 4:2:0, range coder | 60.15 | 56.20 | 52.80 | 55.54 | 0.88 | 0.94 | 0.92 |
| RGB, Rice | 55.29 | 47.62 | 40.05 | 44.56 | 0.72 | 0.84 | 0.81 |
| RGB, range coder | 76.87 | 77.15 | 64.47 | 70.02 | 0.84 | 0.84 | 0.91 |
| small, 8 bits, Rice | 11.79 | 9.62 | 7.31 | 8.38 | 0.62 | 0.76 | 0.71 |

The numbers of instructions are closer: LLVM needs 0.87 to 1.04 of those of gcc, Direct 1.00 to 1.15. For the first file a simulation counts 4.9 million wrong guesses of branches with gcc, 1.8 with clang, 1.3 with LLVM and 3.2 with Direct.
FLAC needs 0.06 to 0.08 ms for a frame in all four, 0.82 to 0.88 of gcc on LLVM and 0.89 to 1.00 on Direct. That is near the resolution of the clock.

Wasm in node 22, milliseconds for each picture:

| File | Direct | Direct, no SIMD | LLVM | Direct wasm / Direct native |
| --- | --- | --- | --- | --- |
| 8 bits, 4:2:0, Rice | 50.79 | 50.95 | 58.27 | 1.47 |
| the same, range coder | 69.78 | 71.39 | 75.09 | 1.67 |
| 10 bits, 4:2:0, range coder | 83.26 | 84.30 | 87.72 | 1.50 |
| RGB, Rice | 62.08 | 64.79 | 78.59 | 1.39 |
| small, 8 bits, Rice | 11.49 | 11.80 | 12.88 | 1.37 |

H.264 with 1920x1080 pixels, 60 pictures of x264 with about 350 kbit each, one thread. The rows of wasm go through the command line to `framecrc`, and so does C beside them. Other programs used the machine heavily, so take them as rough:

| File | C, gcc | LLVM | Direct | C with `framecrc` | wasm LLVM | wasm Direct | the same, no SIMD |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CABAC | 18.9 | 17.8 | 19.0 | 18.8 | 26.5 | 30.0 | 32.6 |
| CAVLC | 14.3 | 13.8 | 17.8 | 13.3 | 20.7 | 26.1 | 25.4 |

The numbers of instructions do not depend on the others: LLVM needs 0.93 and 0.98 of those of gcc, Direct 1.33 and 1.44.

Slice threads, milliseconds of real time for each picture on LLVM. Other programs used the cores as well, so 4 threads can be faster than this:

| File | 1 thread | 2 | 4 |
| --- | --- | --- | --- |
| 8 bits, 4:2:0, Rice | 29.7 | 14.8 | 9.8 |
| 10 bits, 4:2:0, range coder | 51.5 | 26.9 | 18.9 |
| small, 8 bits, Rice | 7.1 | 3.8 | 3.4 |

In the small file the two slices of a row share a column of chroma, so only the rows run side by side. C lets its threads write there at the same time.

## FATE

`make fate-list` of the reference build names 6,020 tests. `tests/fate/cases.json` has 1,755 of them as data: all commands, inputs and expected output, 75 for the first filters (tier `0f`), 1,623 for tier 1 and 57 for encoders. All 1,755 pass on the reference build through
the same runner, so a case that fails on the port is a difference of the port. `cases-av1.json` adds 18 AV1 files, since FFmpeg has no AV1 decoder in C. `cases-damage.json` has 2 with damaged H.264, which the files of FATE
do not find; `tools/oracle/gen_damage_cases.py` makes it and its references with FFmpeg in C.

```sh
sh tools/oracle/reference.sh PATH/TO/ffmpeg-9.1     # once: the reference build and the generated inputs, in $SILK_FFMPEG_CACHE
python3 -I tools/oracle/fetch_samples.py --cases tests/fate/cases.json --lock tests/fate/samples.lock.json \
  --dest ~/.cache/silk-ffmpeg/fate-suite --select '^(wav-|probe-format-codec-trac11581|seek-bad)'
sh tools/oracle/run.sh                              # native
sh tools/oracle/run.sh --wasm apps/web/out/av.wasm  # wasm
```

- `run.sh` asks the program for its components and runs the cases whose components all exist. So the cases of a package switch on when the package fills its `components()`.
- A few generated inputs are made from samples. Run `reference.sh` again after fetching samples for new cases; it only makes what is missing.
- **Samples are never committed.** All of tier 1 needs 1,041 files with 581 MB. The lock file has the size and SHA-256 of each.
- `tests/fate/fast.json` orders the cases by how much new code they reach for each millisecond: `--fast tests/fate/fast.json` picks a set that runs in seconds.
- `tools/oracle/bisect_case.py` finds where a decoder goes wrong: packets, headers, key frames, without loop filter, all. It names the frame, plane and block.
- Cases that call FFmpeg's seek program run `apps/seek`, and those with ffprobe run `apps/ffprobe`. With `--wasm` only the steps of `ffmpeg` run in the module, the others use the native programs.

## Known differences

Those that belong to one package stand in its `src/lib.silk`. These are of the drivers and programs, or of more than one package:

| Where | C | The port | Why |
| --- | --- | --- | --- |
| Float samples to integers that do not fit | `lrintf` gives the smallest number or 0 | the largest or smallest number | Undefined in C. The port checks the range first, so it is the same on all targets. The smallest value that differed was 65,569.3 for 16 bits, where the limit is 65,536 |
| `pad` behind a decoder, `overlay` and `nullsrc` | depends on memory and threads | does not | `packages/filters/video/src/lib.silk` |
| A cover beside sound, with `-frames:v`, `-shortest` or a copy to `framecrc` | the number of sound packets and the place of the cover change from run to run | the cover comes first, and the sound ends soon after it | Threads: it depends on how far the sound is when the cover ends |
| Graph with several inputs, one of which has no frame behind `-ss` | mostly an empty stream, sometimes 234, from run to run | mostly 234 | Threads: it depends on which input ends first |
| 69, too many packets that cannot be decoded | stops somewhere | may have written more before it stops | Threads |
| An output of a chained graph (`concat`) that gets no frame | says a time base of 1/1000000 | that of the filter in front | |
| More than 64 channels in a file of which no frame can be decoded | refused, 234 | an output without frames | FFmpeg sets up the conversion from the header; the port sees it with the first frame. With frames both refuse it |
| WAV output of a codec that WAV cannot hold | leaves 20 bytes or an empty file, 218 | leaves nothing, 218 | |
| Output that is the input under another name, `./a.wav` for `a.wav` | replaces it while it is read | refused | The input would be lost |
| Damaged files that another demuxer of FFmpeg takes | AVI, raw PCM, AC-4 and others | `InvalidData` | Not ported |
| An option that fails after the output was opened | leaves an empty file | leaves none | |
| "Last message repeated 5 times", and reasons of a command that failed | printed | each message is printed, and only the kind of an error | |
| `-xerror` with damage that the decoder of H.264 conceals | ends with an error | goes on | A frame does not say yet that a part of it was concealed |
| `-stats_enc_*` of two streams into one file | the order of lines depends on threads | by time | |
| Channel layouts with more than 72 channels, or with names for channels, `FL@left` | kept | only the number of channels, or an error | |
| `-print_graphs` and its relatives, `-profile`, `-muxpreload`, `-drop_changed`, `-discard` with other words than `none`, `default` and `all` | do what they say | an error | Not ported |
| Dirac and VC-2, copied | key frames and exact sizes from the parser | no packet is a key frame, so a copy is empty | The parser comes with `av_dirac_vc2` |
| A decoder that is not for the codec of the stream, `-c:a mp2` for an MP3 file | the samples that the encoder added at the start come out | they are cut off | |
| Damaged VP9 and H.264 with frame threads | another result for each number of threads, and for H.264 from run to run | VP9 always the same, H.264 as in C | What a damaged picture shows depends on how far the one before it is. With one thread both are equal to C |
| `split` with more than 50 outputs of which one ends early | fails in some runs | does not | Threads |
| Copy of one raw HEVC file to `ismv`, whose times go too far apart | stops at an assertion | is written | |
| Options | many | an error for each that is not ported | See rule 2 in [AGENTS.md](../AGENTS.md) |

## Mathematics

Tables of codecs come from `sin`, `cos`, `pow` and so on, whose last bit depends on the C library. FFmpeg calls glibc 2.39 here. The port calls the same library natively, and on
WebAssembly the functions of `std.math`, which are those of musl. Compiler 12960-7ebb5c2885fd.

**Tables and transforms.** Every kind of transform of `av_tx`, forward and inverse, in 35 lengths from 2 to 8,192, and the sine and KBD windows of those lengths, made by a C program with FFmpeg's libavutil, natively, and by wasm modules from Direct and LLVM:

| Results | Numbers | C and native | C and wasm | C with and without FMA |
| --- | -: | -: | -: | -: |
| Transforms in `f32`, two scales | 903,136 | 0 different | 0 | 0 |
| Transforms in `i32`, two scales | 903,136 | 0 | 0 | 0 |
| Windows in `f32` and `i32` | 84,296 | 0 | 0 | 0 |
| Transforms in `f64` | 451,568 | 0 | 239,117 | 25,161 |

The last column is the same C program where glibc may not use the instructions with one rounding: also in C, results in `f64` depend on the processor. Only four filters use `f64`: `dialoguenhance`, `afir`, `afftdn` and `adeclick`.
Direct and LLVM agree in every number, natively and on wasm.

**Single functions**, on wasm against glibc on a processor with FMA:

| Function | Numbers | Different in the last bit |
| --- | -: | -: |
| `sin`, `cos` in `f64`, for tables of FFTs | 2,097,192 | 64,506, and 0 after rounding to `f32` or 32 bits |
| `exp`, `pow`, `log`, `log2`, `exp2` in `f64` | 3,000,000 each | 2,095, 2,130, 31, 154, 0. Without FMA: 0 for the first four |
| `exp`, `exp2`, `pow`, `log`, `log2` in `f32` | 3,000,000 each | 0 |
| `sinf`, `cosf`, `cbrtf`, `log10f` of musl | 3,000,000 each, windows for the first two | about 1 in 100 of the first two, 1 in 10 of `cbrtf`, 1 in 25 of `log10f` |

So `av_core` has its own `sinF32`, `cosF32`, `cbrtF32`, `cbrtF64`, `log10F32`, `log10F64` and `atan2F32`, from the sources of glibc. **Use them for tables.** Against glibc they were compared for all 2^32 numbers of `f32`: 0 differ without FMA; with it 12 sines and 22 cosines
do, all for arguments above 17. `cbrtF64` and `log10F64` had no difference in 200,000,000 numbers. A table in `f64` that is not rounded, such as one of `sin`, has a few results that differ on wasm; no codec of the port has one so far.

## Fuzzing

There is no fuzzer in the repository yet. Before a component is listed: change bytes of its headers, cut the files, and compare the exit code and output with C. Use the program of
`silk build -O3 -fbounds-checks`: an index out of bounds ends it with exit code 134, as with `-O0`, and it is much faster. Run the same files on `silk build -O3`, which has no
checks: its results must be the same.

For WAV, 3,400 files were made: 16 formats of 8 to 64 bits, 1 to 65 channels, rates from 1 to 2^31 - 1, odd and cut-off sizes, wrong `fact`, `ds64`, `bext` and masks, and up to 8 changed places in the header.
Each was decoded and copied, 6,800 comparisons for each program:

| Comparisons | |
| -: | - |
| 6,437 | the same exit code and the same bytes |
| 211 | copying a codec that is not PCM |
| 106 | float samples that do not fit |
| 27 | files that FFmpeg reads as another format, or in a codec that is not ported |
| 19 | more than 64 channels and no frame |

- The programs of `-O0`, `-O3` and LLVM `-O3` never differed from each other. None stopped at a bounds check, crashed or ran out of time. Valgrind found nothing in 125 of the files on LLVM `-O3`.
- The three wasm modules gave the same as the native program for the first 1,900 files, 3,800 of 3,800 each, and the player read, sought and closed them without a trap.
- 600 files through a pipe gave the same kinds of difference and no others.
