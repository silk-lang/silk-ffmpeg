# silk-ffmpeg

A port of [FFmpeg](https://ffmpeg.org) 9.1 to [Silk](https://github.com/silk-lang/silk): the same formats, in packages that can be used one by one, natively and in WebAssembly.

**Milestone 3 is complete.** It reads and writes MP4, MOV, Matroska, WebM, MPEG-TS and Ogg, decodes H.264, HEVC, VP8, VP9, AV1, VVC, AAC, MP3, Opus, Vorbis, FLAC, JPEG, PNG, GIF and WebP, reads and writes subtitles,
scales, resamples and filters, fetches over HTTP/HTTPS, TCP and UDP, natively and in a page (local network protocols are native). **It has no encoder for H.264, HEVC, VP9 or MP3**, which FFmpeg does not have itself either, and says so when asked.
A page plays MP4 or WebM with the package in [apps/npm](apps/npm/README.md), through WebCodecs or a module of 1.5 MB (`mp4.wasm`) or 856 KB (`webm.wasm`).
What works gives what FFmpeg gives, bit for bit; [docs/TESTING.md](docs/TESTING.md) says how that was compared, and what differs.

## What works

| | |
| --- | --- |
| Demuxers | 126: MP4 and MOV with HEIF and AVIF, Matroska and WebM, MPEG-TS, Ogg, IAMF, WAV, FLAC, MP3, ADTS and LOAS, AC-3, TTA, DSF, APNG, GIF, WebP, 30 kinds of pictures one by one or as a sequence, Y4M, IVF, raw AV1/OBU, raw PCM, raw H.264, HEVC, VVC and other raw video, `concat`, 23 formats of subtitles. What has no decoder can be copied. Seeking where FFmpeg has it |
| Muxers | 114: MP4, MOV and their relatives with fragments, Matroska and WebM with chunks for DASH, MPEG-TS, Ogg, IAMF, WAV, FLAC, MP3, ADTS, LATM, TTA, pictures and sequences, APNG, GIF, WebP, Y4M, IVF, OBU, raw streams, 11 formats of subtitles; `framecrc`, `crc`, `md5`, `framemd5`, `framehash`, `hash`, `streamhash`, `uncodedframecrc` |
| Decoders | 110: H.264, HEVC, VP8, VP9, AV1 (single-threaded, from `dav1d` 1.5.3), VVC (single-layer), FFV1, JPEG, JPEG-LS, PNG, APNG, GIF, WebP and other pictures, raw video; AAC with HE-AAC, xHE-AAC and LATM, MP1, MP2, MP3, Opus, Vorbis, FLAC, ALAC, TTA, DSD, 36 PCM formats; text and bitmap subtitles, closed captions |
| Encoders | 76: FFV1, JPEG, lossless JPEG, JPEG-LS, PNG, APNG, GIF and other pictures, raw video; AAC, MP2, Opus, Vorbis, FLAC, ALAC, TTA, PCM; text and bitmap subtitles. **None for H.264, HEVC, VP8, VP9, MP3 and WebP**: FFmpeg takes those from other libraries |
| Parsers, bitstream filters | 27 parsers (incl. AV1, VVC) and 58 filters, among them `h264_mp4toannexb`, `hevc_mp4toannexb`, `h264_metadata`, `hevc_metadata`, `av1_metadata`, `av1_frame_merge`, `av1_frame_split`, `vp9_superframe`, `aac_adtstoasc`, `trace_headers`, `setts`, `trim`, `dts2pts` |
| Filters | 92: `scale`, `aresample`, `rotate`, `transpose`, cutting and joining, times and rates, `crop`, `pad`, `overlay`, `blend`, stacks and tiles, boxes and fades, flips, `split`, `concat`, `select`, `loop`, `pan`, `amix`, `volume`, `atempo`, `movie`, commands, test sources |
| Protocols | 17 registered (including `file` and `pipe` in the host): `http`, `https`, `tcp`, `udp`, `tls`, `concat`, `concatf`, `subfile`, `crypto`, `cache`, `async`, `data`, `md5`, `fd` and related schemes |
| Programs | `ffmpeg` and `ffprobe` (incl. `-print_graphs` / `-print_graphs_file`), a module for browsers and node (`mp4.wasm` and `webm.wasm`), a player as a small module |

72 of 153 packages have code (reported by `python3 -I tools/scaffold/scaffold.py --status`). The others are stubs: they have a name, their dependencies and nothing else. [docs/PACKAGES.md](docs/PACKAGES.md) lists all.
The whole of FFmpeg 9.1 has 2,219 components, and `ffmpeg -components` reports 621 here (including `lavfi`, which counts as a device);
[docs/ROADMAP.md](docs/ROADMAP.md) says in which order the others come. Legacy formats are last.

## Build

You need [Silk](https://github.com/silk-lang/silk), release 13080 or later (`install.sh --latest`).

```sh
silk build -j 2
silk test -j 2
apps/ffmpeg/.silk-cache/out/ffmpeg -i tests/samples/s24_5.1_ext.wav -f framecrc -
```

```text
#software: Lavf63.16.100
#tb 0: 1/2000
#media_type 0: audio
#codec_id 0: pcm_s16le
#sample_rate 0: 2000
#channel_layout_name 0: 5.1
0,          0,          0,      128,     1536, 0x388df6c2
0,        128,        128,       72,      864, 0xf357acb4
```

For a CPU with AVX2 there is a faster program. It does not check the CPU, and crashes on one without AVX2. It took less time than FFmpeg with assembly in 47 of 47 common jobs ([how and how sure](docs/TESTING.md#speed-of-what-people-do-most)). It needs a compiler later than 13290:

```sh
silk build -m ffmpeg -O3 --backend=llvm -march=x86-64-v3 --cfg wide
```

`ffmpeg -components` prints what is built in, and `apps/ffprobe/.silk-cache/out/ffprobe -show_streams FILE` what is in a file. As in FFmpeg, a file that exists is only replaced with `-y`.

## Play and read MP4 in a page

[apps/npm](apps/npm/README.md) is a package with types and no dependencies. It is not published yet; `npm pack` in that directory makes a file that `npm install` takes.

```js
import { Player } from 'silk-ffmpeg/player'

const player = new Player(document.querySelector('canvas'))
await player.open(file)            // a File, an address, or bytes
await player.play()
```

`apps/play` is a page around it. After `silk build`, serve this directory with a server that answers range requests, such as `npx http-server -p 8080`, and open `http://127.0.0.1:8080/apps/play/`.

## The command line in a page or in node

`silk build` also writes `apps/web/out/av.wasm`. `apps/web/av.mjs` loads it.

```js
import { fromBytes, Module } from './av.mjs'

const av = await Module.load(await WebAssembly.compileStreaming(fetch('av.wasm')))

// The command line, on files in memory.
const { code, log, files } = await av.run(['-i', 'in.wav', '-c:a', 'pcm_f32le', 'out.wav'], { 'in.wav': fromBytes(bytes) })

// A player. Pictures and sound come in the order of the file; `kind` says which one it is.
const player = await av.open(fromBytes(bytes))
await player.seek(1.5)
for await (const sound of player) play(sound)
player.close()
```

`av.wasm` has everything and is large. A module that plays MP4 with H.264 and AAC has 1.5 MB (0.57 MB with gzip), one for WebM with VP9 and Opus 0.8 MB, and `apps/player` shows how such a module is made.

In a worker, `fromUrlSync(url)` reads only the parts of a file that are needed. On the main thread, `fromUrl` and `fromBlob` do, in browsers with JSPI.

## In a Silk program

Depend on the packages that you want by path. A program names its components, and what it does not name is not in it. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#4-a-program) has the code.

## Documents

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): the design and its reasons
- [docs/ROADMAP.md](docs/ROADMAP.md): the order of work, with the inventory of FFmpeg
- [docs/PORTING.md](docs/PORTING.md): how C becomes Silk. [AGENTS.md](AGENTS.md): the rules
- [docs/TESTING.md](docs/TESTING.md): how it is compared with FFmpeg, with results
- [docs/COMPILER.md](docs/COMPILER.md): what Silk needs

## Licence

LGPL 2.1 or later, as FFmpeg. Parts under the GPL are in packages of their own below `packages/gpl` and are only in programs that ask for them. See [NOTICE](NOTICE).
