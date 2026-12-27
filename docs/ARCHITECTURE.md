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
| Component and driver | A component does what its C file does. What FFmpeg does around it for all of them (`decode.c`, `demux.c`, `mux.c`, `avfiltergraph.c`) is in a driver, once: `av_codec`, `av_demux`, `av_mux`, `av_graph` |
| Decoder | `decode` gives frames to a sink and returns the bytes that it used; `drain` and `flush`. No codec is asked twice for the same thing. One that can work on several packets at once is a `StepDecoder`, see section 5 |
| Lookup | A driver finds parsers, decoders and filters among the components that the program lists. A demuxer that needs a parser says so with `Stream.parsing` and depends on none |
| Options | Each component has a table of names, types, ranges and defaults, as `AVOption`. The field is found by its name when the program is compiled. A name that nobody knows is an error |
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

A wasm module with a `Player` for the first list has 299,447 bytes (94,316 with gzip), for the second one 236,974 (89,220). Neither has the text of a muxer that it does not name. The first version had 114,129 and 55,072: what came since is
the driver of demuxers, which is the same for every format, so a second format adds only itself.
One decoder of a package cannot be chosen yet, since a package gives its descriptors as one list.

## 5. From file to frame

1. `findFormat` skips an ID3 tag, reads the start of the input and asks each `probe`, with FFmpeg's rules: the best score wins, a tie finds nothing.
2. `open` of the demuxer reads the header and says which streams there are.
3. `next` gives packets. `Decoding` finds the decoder for the stream and sends each packet through it, coming back with the rest while bytes are left.
4. Frames go to a sink: an encoder and a muxer in `transcode`, a queue in `Player`.

`packages/core/base/src/plug.silk` has all interfaces. Each of them has a real use: WAV and PCM in the program, and in `tests/conformance/src/toy.silk` a container, a video codec with references in both directions and a
sound codec, which go through all drivers together. The drivers of demuxing, muxing, graphs and times were compared with the C functions on random files, streams and graphs.

### What a driver adds

| Driver | Its work, with the C function |
| --- | --- |
| `av_demux.Demuxing` | Frames out of pieces (`parse_packet`), missing `dts`, `pts` and durations (`compute_pkt_fields`), times that start again from 0 (`wrap_timestamp`), streams that appear late, the index, seeks (`av_seek_frame`), and `findStreamInfo` |
| `av_codec.Decoding`, `Encoding` | The filters of a decoder, properties of frames, skipped samples, cropping, the best guess of a time, frame threads; checks of an encoder, silence behind the last sound |
| `av_codec.Parsing`, `FilterChain` | `av_parser_parse2` with the times of `ff_fetch_timestamp`; a chain from its text |
| `av_mux.Muxing` | Order of packets by time, times below 0, filters that `check` asks for, tags |
| `av_graph.Graph` | Formats that filters agree on, converters between them, which filter runs next, ends of streams |
| `av_media` | What the command line does with times between all these (`fftools`) |

Reasons for what is not obvious:

- **The driver owns the `Reader`, the `Writer` and the `Container`**, and lends them for each call. In the first version a demuxer kept its reader. But the driver has to move it to an entry of the index, and to look for errors of the output
  behind each call. Now there is one position and one list of streams, as with `AVFormatContext`.
- **`params` of a decoder can be written by the driver.** In C a parser and a decoder share one `AVCodecContext`: the MPEG-4 parser finds out that there are B pictures, and the first `dts` of the file
  depends on it. A comparison with C showed the difference at once when each had its own.
- **A demuxer asks for stream information without knowing who has it.** It adds a stream with what the header says and sets `parsing`. `findStreamInfo` opens the parser and the decoder that are linked, gives them packets, keeps
  these packets for later, and stops where `avformat_find_stream_info` stops. Without a decoder in the program the rest still works, and it returns false when nothing is known.
- **Times inside the drivers are `i64`** with one value for "unknown", like `AV_NOPTS_VALUE`, while everything public has `Option<i64>`. `compute_pkt_fields` compares and adds unknown times, and the result of that is part of
  what framecrc prints.
- **Side data is stored as the bytes of the C struct**, since framecrc and framemd5 hash these bytes. Typed structs such as `SkipSamples` read and write them.
- **A filter has two interfaces.** Most filters are a `FrameFilter`: a frame goes in at an input, frames come out. A filter that has to know what waits at which input is a `Filter` with `activate`, as in C. `FrameSync` is `framesync.c`
  for filters with two or more inputs.
- **`Encoding` does not cut sound into frames** of the length that the encoder wants. That is `SampleFifo` in `av_media`, as in the command line, or the sink of a graph.

### Several packets at once

`Decoder` is for one packet after the other. `StepDecoder` splits the work where C calls `ff_thread_finish_setup`:

1. `begin` runs for one packet after the other. It reads the headers, finds the references, takes a picture from its `FramePool`, decides which picture is shown next, and puts the rest into tasks.
2. A task owns all that it needs: the packet, the `PictureWriter`, shares of its references, copies of the headers. It reports rows, and waits only for rows of pictures whose tasks started before.
3. The driver keeps as many packets under way as there are threads, and gives frames in the order in which `begin` named them, always the same number of packets later. Giving them as soon as they are finished is
   quicker, but then the order in which a muxer gets sound and pictures depends on luck: a comparison of damaged files found that. With one thread it runs each task at once, and nothing ever waits.

So there is no second decoder context for each thread and no `update_thread_context`. The decoder itself needs no lock, and the compiler checks what goes to another thread.
A picture is only writable through its writer, and only readable through `plane(i, rows, waiter)`, which waits first. When a writer goes away, after an error too, the picture counts as finished, as with
`ff_thread_report_progress(INT_MAX)`.

How the four large codecs fit. This was read from their C code and not tried:

| Codec | How C does it | Here |
| --- | --- | --- |
| H.264 | `ff_thread_finish_setup` once the header of the last slice that the next packet depends on is read. Rows are reported behind the loop filter, for each field alone. Direct prediction reads motion of the other picture | `begin` parses all slice headers of the packet. `Picture.startFields` gives a writer for each field, which can come in two packets. Motion is a `Table` with its own progress |
| HEVC | Setup ends after the first slice header and the reference sets. Reports rows minus those that the filters still change. `mvs.c` waits for motion of the picture in the same place. WPP and tiles with `execute2` | The same. Motion and pixels can have separate progress. Rows of WPP are a `forEach` inside the task, which wait for each other with `Progress` |
| VP9 | If probabilities adapt, the next frame needs those counted in this one. With frame threads C then reads all symbols in a first pass, adapts, ends the setup, and reconstructs in a second pass. The segment map and the motion of the frame before are awaited by rows | The first pass is in `begin`, and its blocks and coefficients move to the task. Else, everything is in the task. The two maps are `Table`s |
| VVC | One decoder with a task for each CTU and stage, and `VVCProgress` with one counter for motion and one for pixels | One task for each picture, with the stages as jobs. `Table` for motion and `Picture` for pixels are the two counters |

Threads inside one picture are `forEach(env.jobs, n, &job)`, in both kinds of decoder. A task can use it too: an executor lets a thread that waits for its own jobs do them.
`transcode` turns frame threads on when the program lends more than one thread, as the command line of FFmpeg does.

### What is still open

Groups of streams (`AVStreamGroup`), commands to filters while they run, side data that belongs to a link of a graph, pictures of hardware, and demuxers that open other files, as HLS does. Changes to these interfaces are made in one place and by
one person at a time, and move all components with them.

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
| The interfaces fit small codecs but not H.264, HEVC, VP9 or VVC | Section 5 says how each of them fits. FFV1 and Matroska in milestone 1 are the first real ones; H.264 in milestone 2 is the test of `StepDecoder` |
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
