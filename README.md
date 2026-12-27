# silk-ffmpeg

A port of [FFmpeg](https://ffmpeg.org) 9.1 to [Silk](https://github.com/silk-lang/silk): the same formats, in packages that can be used one by one, natively and in WebAssembly.

**This is a skeleton with one part that works.** It can read, write and convert WAV files with PCM sound. It cannot play MP4, MP3 or anything else yet, and it says so when asked. The parts that work give exactly what FFmpeg gives.

## What works

| | |
| --- | --- |
| Demuxer | WAV, with seeking |
| Muxers | WAV, `framecrc`, `crc`, `md5`, `framemd5` |
| Decoders | 33 PCM formats |
| Encoders | 29 PCM formats |
| Programs | `ffmpeg` with a small part of its options, a module for browsers and node, a player for sound |

10 of 150 packages have code. The others are stubs: they have a name, their dependencies and nothing else. [docs/PACKAGES.md](docs/PACKAGES.md) lists all, and
`python3 -I tools/scaffold/scaffold.py --status` those with code. The whole of FFmpeg 9.1 has 2,219 components;
[docs/ROADMAP.md](docs/ROADMAP.md) says in which order they come. Legacy formats are last.

## Build

You need [Silk](https://github.com/silk-lang/silk), release 12510 or later (`install.sh --latest`).

```sh
silk build -j 2
silk test -j 2
apps/ffmpeg/.silk-cache/out/ffmpeg -i tests/samples/s24_5.1_ext.wav -f framecrc -
```

```text
#tb 0: 1/2000
#media_type 0: audio
#codec_id 0: pcm_s16le
#sample_rate 0: 2000
#channel_layout_name 0: 5.1
0,          0,          0,      128,     1536, 0x388df6c2
0,        128,        128,       72,      864, 0xf357acb4
```

`ffmpeg -components` prints what is built in. As in FFmpeg, a file that exists is only replaced with `-y`.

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
