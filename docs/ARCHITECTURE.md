# Architecture

Two designs were made before this repository. One started from the work of porting, the other from the programs that will use the result. Both were prototypes that ran. This page says what was
chosen, and why.

## 1. The choice

| | Port first | Embedder first |
| --- | --- | --- |
| Modularity | A package for each component, constant descriptors | The same, and components are passed as constants: nothing central at all |
| WebAssembly | Blocking reads, from a worker or with JSPI | Demuxers start over when bytes are missing; works on the main thread |
| Porting side by side | Strong: all stubs in the first commit. 40 of 40 trial branches of the prototype merged, against 1 of 40 with central lists; for this repository see section 9 | Weaker: demuxers have to be written in another order than in C |
| Closeness to C | Contracts compared with C at each step: several frames in a packet, bytes used, padding | Own pull interface, further from C |
| Speed | Same: tables of functions, slices, threads that the program lends | Same |
| Honesty about risk | Names what limits parallel work, with numbers | Names the size of browser modules, with numbers |

**Port first is the base.** The largest cost by far is porting about a million lines, and a rule that makes every demuxer different from its C source would be paid 371 times. From **embedder first** come:
descriptors without any list in a library, licence bits that are checked at compile time, a pull-style player on top of the sinks, one package that has everything, and the
target of small browser modules.

The drawback of the choice: on the main thread of a page a module can only be used with JSPI. Elsewhere it runs in a worker, which a page wants for decoding anyway.

## 2. Decisions

| Question | Decision |
| --- | --- |
| Unit of work | One package for each component family: 150 packages. All exist from the start, as stubs that contain nothing |
| Registry | None. `components()` of each package is constant data; a program lists what it wants. `av_all` and `av_all_gpl` list everything |
| Decoder | `decode` gives frames to a sink and returns the bytes that it used; `drain` and `flush`. No codec is asked twice for the same thing |
| Player | `av_media.Player` pulls: `next()` returns a frame. `transcode` is the loop of the command line |
| Input | `readAt(offset, bytes)`, blocking, given by the program. A demuxer borrows it for each call |
| Output | `create` is called with the first packet and not before, so a run that fails early leaves an old file alone |
| Surroundings | `Env` with allocator and executor is lent for each call and never stored |
| Threads | Components call `forEach(env.jobs, n, job)`. Threads exist only in `av_native`. Sequential on wasm until COMPILER item 9 |
| Time | `Option<i64>`, no magic number |
| Errors | One small `Error`. Exit codes of the tool follow FFmpeg |
| SIMD | Tables of functions for each DSP area. Scalar code is the reference; vector code comes in milestone 4 |
| Numbers | No contraction and no reordering of floats: scalar, vector, native and wasm give the same bits |
| Backends | Direct for daily work and for wasm releases; LLVM `-O3` for native releases. Look at wasm again after COMPILER item 5 |
| Licence | LGPL 2.1 or later. GPL files only below `packages/gpl`. Eleven components with LGPL source that upstream enables only with `--enable-gpl` carry `LICENSE_GPL` as well: we follow upstream |
| Command line | A strict subset of FFmpeg's. An option that is not supported is an error |
| What FFmpeg has only through libraries | See section 7 |

## 3. Packages

```text
packages/core/      base (av_core), bits, dsp, tx, hash, codec, demux, mux, riff, tags, resample, scale, graph ...
packages/codecs/    one for each family: h264, hevc, aac, flac_alac_tta ...
packages/formats/   demuxers and muxers
packages/filters/   filters, by area
packages/bsf, cbs, net, cli
packages/gpl/       everything under the GPL
packages/media      find a format, decode, play, transcode
packages/tool       the command line as a library, for native and wasm
packages/native     files and threads of an operating system
packages/wasm       memory and input of a wasm host
packages/all_lgpl, packages/all_gpl
apps/ffmpeg, apps/web
```

- Dependencies point downwards: apps, `tool`, `media`, components, `core`. A component may also use another family, as in C:
  there are 128 such dependencies, and `av_opus` needs `av_vorbis`. The functions that cause them should move to `core` when they are ported. [PACKAGES.md](PACKAGES.md) lists all of them; `tools/scaffold/layout.json` has the
  dependencies.
- A package without code has a manifest, a facade that says "Not ported yet", and an empty `components()`. It does not claim anything, and `ffmpeg -components` does not show it.
- A program that lists fewer components is smaller. A program that does not depend on a package never compiles it.
- The largest groups (`older`, `legacy`, `video_special` and others) will be split when somebody starts on them.

## 4. A program

```silk
import av_core { allows, ComponentSet }
import av_pcm
import av_wav

const LINKED: [2]ComponentSet = { av_wav.components(), av_pcm.components() }
static assert(allows(LINKED[..], 0), "this program is LGPL")
```

`apps/ffmpeg/src/main.silk` and `apps/web/src/main.silk` do this with `av_all`.

A set can also have a part of a package. This plays WAV and has no muxer and no encoder:

```silk
const LINKED: [2]ComponentSet = { { .demuxers = av_wav.components().demuxers }, { .decoders = av_pcm.components().decoders } }
```

A wasm module with a `Player` for the first list has 114,129 bytes (28,369 with gzip), for the second one 55,072 (24,445). Neither has the text of a muxer that it does not name.
One decoder of a package cannot be chosen yet, since a package gives its descriptors as one list.

## 5. From file to frame

1. `findFormat` skips an ID3 tag, reads the start of the input and asks each `probe`, with FFmpeg's rules: the best score wins, a tie finds nothing.
2. `open` of the demuxer reads the header and says which streams there are.
3. `next` gives packets. `Decoding` finds the decoder for the stream and sends each packet through it, coming back with the rest while bytes are left.
4. Frames go to a sink: an encoder and a muxer in `transcode`, a queue in `Player`.

`packages/core/base/src/plug.silk` has all interfaces. They were proven with WAV and PCM only. **They are not frozen.** Milestone 1 puts components of other kinds through them first: a parser, a
bitstream filter, a video codec with delay, a filter with two inputs.

Frame threads will need more: a decoder that splits into `begin`, which reads headers in order, and `run`, which decodes rows and waits for rows of other frames. `Progress`, `Waiter` and `Bands` are there for it. The split
of H.264, HEVC, VP9 and VVC has to be designed before their bodies are written.

## 6. WebAssembly

`apps/web` builds three modules from one source: the default one, one without SIMD, and one from LLVM for comparison. All import seven functions: memory growth, open, size, read, write, rewrite and log. They were run in node and in Chrome.

- `Module.run(args, inputs)` is the command line on files in memory or behind a URL. `Module.open(input)` gives a `Player` that returns sound as `Float32Array`s and seeks.
- `fromUrlSync` reads with synchronous range requests, in a worker. `fromUrl` and `fromBlob` are asynchronous and need JSPI.
- An error of a component is a `MediaError`. A panic is a `WebAssembly.RuntimeError` and ends the instance; load the module again. No panic is known.
- Planned: smaller modules for one purpose, an npm package with types, WebCodecs where the browser has a decoder, frames without a copy.

## 7. What FFmpeg does not have itself

FFmpeg 9.1 has no software decoder of its own for AV1, and no encoder of its own for H.264, HEVC, AV1, VP8, VP9, MP3, WebP, Theora and others. They come from other libraries. So a full port of FFmpeg alone does not give the same formats.

1. **AV1 decoder:** a port of dav1d, in tier 1. Two C decoders agree on the references in `tests/fate/refs-extra/av1`.
2. **Encoders:** optional native bindings to the C libraries, and WebCodecs in browsers. Then ports, each a project of its own, first MP3 and WebP.
3. **Hardware** adds speed and no formats. Native only, after tier 3.

Bindings and hardware have no packages yet. They are in `inventory/work.json` with the tiers `X` and `H`. The licences of dav1d, LAME and libwebp must be read before that work starts.

## 8. Risks

| Risk | What we do |
| --- | --- |
| The interfaces fit WAV and PCM but not a real video codec | Milestone 1 tests other kinds before the freeze |
| More than about 6 workers gain nothing while each waits for its dependencies | Freeze signatures of `core` first; give codecs recorded packets instead of a demuxer |
| A codec passes FATE and is wrong elsewhere | Comparison with the C function on random and damaged input; many components have no case in FATE at all |
| Speed of a whole decoder is unknown | Only kernels were measured. Measure H.264 as soon as it works, in milestone 2 |
| Size of browser modules is unknown for real codecs | A limit for each published module |
| Changes of Silk break the port | One compiler version for everybody, updated on purpose |
| AArch64, macOS, Windows, Firefox and Safari | Nothing here ran there yet |

## 9. Many people at once

Porting a package changes that package and nothing else. All lists hold every package from the start, `tests/conformance` runs the tests of all packages in one program, and
no file says how many packages are done. In a trial, ten branches each gave code, a component and a test to one stub and ran the scaffold script: 10 of 10 merged, all ten tests
ran, and all ten components were in the program. The first layout of this repository had the list of tests and the state of packages in shared files, and 1 of 10 merged.

What still has to wait for something else:

- **Core.** 16 of its 19 packages are empty, and every codec needs some of them. Until they have code and their signatures are frozen, ten people have to work on core and on scalar DSP
  functions, not on ten codecs.
- **Other families.** When core is done, 15 packages of tier 1 that are not started need nothing else: `av_h264`, `av_aac`, `av_vp9`, `av_vorbis`, `av_flac_alac_tta`, `av_dca`, `av_png_gif`,
  `av_pnm_dpx_bmp_raw`, `av_text_subtitles`, `av_cbs_h264`, `av_cbs_h265`, `av_cbs_h266`, `av_filters_audio`, `av_filters_video` and `av_net_http`. The others wait, the longest chain is 16 packages.
- **Shared samples.** `tools/reference/samples.py` and `tests/samples/index` are one list for all formats. Use cases of FATE instead of new samples there.
