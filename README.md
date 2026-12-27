# silk-ffmpeg

A port of [FFmpeg](https://ffmpeg.org) 9.1 to [Silk](https://github.com/silk-lang/silk): the same formats, in packages that can be used one by one, natively and in WebAssembly.

**Early work: the shared parts are there, and the first formats run through them.** It reads Matroska and WebM, FLAC and WAV, decodes H.264, FFV1, FLAC and PCM, encodes the last three, and filters pictures and sound. It cannot play MP4, MP3 or anything else yet, and it says so when asked.
What works gives what FFmpeg gives, bit for bit; [docs/TESTING.md](docs/TESTING.md) says how that was compared, and what differs.

## What works

| | |
| --- | --- |
| Demuxers | Matroska and WebM, FLAC, WAV, raw H.264, raw video (`rawvideo`, `bitpacked`, `v210`, `v210x`), all with seeking; the manifest of WebM for DASH |
| Muxers | FLAC, WAV, `framecrc`, `crc`, `md5`, `framemd5`. **No Matroska yet**, so FFV1 can be made but not put into a file |
| Decoders | H.264, FFV1, FLAC, raw video, 33 PCM formats |
| Encoders | FFV1, FLAC, raw video, 29 PCM formats |
| Parsers, bitstream filters | H.264, FFV1 and FLAC; `noise` |
| Filters | 31: cutting and joining, times and rates, `crop`, `pad`, `overlay`, flips, `split`, `concat`, formats, test sources. No scaling, and no change of the sample rate |
| Programs | `ffmpeg` and `ffprobe` with a part of their options, a module for browsers and node, a player for sound |

33 of 150 packages have code: 13 with components, and 20 with shared parts and programs. The others are stubs: they have a name, their dependencies and nothing else. [docs/PACKAGES.md](docs/PACKAGES.md) lists all, and
`python3 -I tools/scaffold/scaffold.py --status` those with code. The whole of FFmpeg 9.1 has 2,219 components, and 119 of them are here;
[docs/ROADMAP.md](docs/ROADMAP.md) says in which order the others come. Legacy formats are last.

## Build

You need [Silk](https://github.com/silk-lang/silk), release 12960 or later (`install.sh --latest`).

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

## In a page or in node

`silk build` also writes `apps/web/out/av.wasm`. `apps/web/av.mjs` loads it.

```js
import { fromBytes, Module } from './av.mjs'

const av = await Module.load(await WebAssembly.compileStreaming(fetch('av.wasm')))

// The command line, on files in memory.
const { code, log, files } = await av.run(['-i', 'in.wav', '-c:a', 'pcm_f32le', 'out.wav'], { 'in.wav': fromBytes(bytes) })

// A player.
const player = await av.open(fromBytes(bytes))
await player.seek(1.5)
for await (const sound of player) play(sound)
player.close()
```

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
