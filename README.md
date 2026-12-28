# silk-ffmpeg

A port of [FFmpeg](https://ffmpeg.org) 9.1 to [Silk](https://github.com/silk-lang/silk): the same formats, in packages that can be used one by one, natively and in WebAssembly.

**Early work, but files of today run through it.** It reads and writes MP4, MOV, Matroska and WebM, decodes H.264, AAC, JPEG, PNG, GIF, FFV1, FLAC and PCM, encodes all of these but H.264, scales, resamples and filters, natively and in a page.
It has no HEVC, VP8, VP9, AV1, Opus, Vorbis or MP3 yet, and no subtitles but as copies, and it says so when asked.
A page plays MP4 with the package in [apps/npm](apps/npm/README.md), through WebCodecs or a module of 1.4 MB.
What works gives what FFmpeg gives, bit for bit; [docs/TESTING.md](docs/TESTING.md) says how that was compared, and what differs.

## What works

| | |
| --- | --- |
| Demuxers | MP4 and MOV with HEIF and AVIF, Matroska and WebM, FLAC, ADTS and LOAS, WAV, APNG, GIF, 33 kinds of pictures one by one or as a sequence, Y4M, IVF, raw H.264, HEVC and other raw video. What has no decoder yet can be copied. Seeking where FFmpeg has it |
| Muxers | MP4, MOV and their relatives with fragments, Matroska and WebM, ADTS, LATM, FLAC, WAV, pictures and sequences, APNG, GIF, Y4M, IVF, 54 raw streams; `framecrc`, `crc`, `md5`, `framemd5` |
| Decoders | H.264, AAC with HE-AAC, xHE-AAC and LATM, JPEG, JPEG-LS, PNG, APNG, GIF, FFV1, FLAC, raw video, 33 PCM formats |
| Encoders | AAC, JPEG, lossless JPEG, JPEG-LS, PNG, APNG, GIF, FFV1, FLAC, raw video, 29 PCM formats. **None for H.264**, as in FFmpeg without x264 |
| Parsers, bitstream filters | 8 parsers and 40 filters, among them `h264_mp4toannexb`, `h264_metadata`, `aac_adtstoasc`, `trace_headers`, `setts`, `trim`, `dts2pts` |
| Filters | 92: `scale`, `aresample`, `rotate`, `transpose`, cutting and joining, times and rates, `crop`, `pad`, `overlay`, `blend`, stacks and tiles, boxes and fades, flips, `split`, `concat`, `select`, `loop`, `pan`, `amix`, `volume`, `atempo`, `movie`, commands, test sources |
| Programs | `ffmpeg` and `ffprobe` with a part of their options, a module for browsers and node, a player as a small module |

45 of 150 packages have code: 21 with components, and 24 with shared parts and programs. The others are stubs: they have a name, their dependencies and nothing else. [docs/PACKAGES.md](docs/PACKAGES.md) lists all, and
`python3 -I tools/scaffold/scaffold.py --status` those with code. The whole of FFmpeg 9.1 has 2,219 components, and 316 of them are here;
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

`av.wasm` has everything and is large. A module that plays MP4 with H.264 and AAC has 1.4 MB (0.55 MB with gzip), and `apps/player` shows how such a module is made.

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
