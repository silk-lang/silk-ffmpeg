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
| Unit of work | One package for each component family: 153 packages. All exist from the start, as stubs that contain nothing |
| Registry | None. `components()` of each package is constant data; a program lists what it wants. `av_all` and `av_all_gpl` list everything |
| Component and driver | A component does what its C file does. What FFmpeg does around it for all of them (`decode.c`, `demux.c`, `mux.c`, `avfiltergraph.c`) is in a driver, once: `av_codec`, `av_demux`, `av_mux`, `av_graph` |
| Decoder | `decode` gives frames to a sink and returns the bytes that it used; `drain` and `flush`. No codec is asked twice for the same thing. One that can work on several packets at once is a `StepDecoder`, see section 5 |
| Lookup | A driver finds parsers, decoders and filters among the components that the program lists. A demuxer that needs a parser says so with `Stream.parsing` and depends on none |
| Options | Each component has a table of names, types, ranges and defaults, as `AVOption`. The field is found by its name when the program is compiled. A name that nobody knows is an error |
| Player | `av_media.Player` pulls: `next()` returns a picture or sound, from one stream of each kind. `transcode` is the loop of the command line |
| Input | `readAt(offset, bytes)`, blocking, given by the program. A demuxer borrows it for each call |
| Output | `create` is called with the first packet and not before, so a run that fails early leaves an old file alone |
| Surroundings | `Env` with allocator and executor is lent for each call and never stored |
| Threads | Components call `forEach(env.jobs, n, job)`. Threads exist only in `av_native`. Sequential on wasm until COMPILER item 9 |
| Time | `Option<i64>`, no magic number |
| Errors | One small `Error`. Exit codes of the tool follow FFmpeg |
| SIMD | Tables of functions for each DSP area. Scalar code is the reference; vector code comes in milestone 4 |
| Numbers | No contraction and no reordering of floats: scalar, vector, native and wasm give the same bits |
| Backends | Direct for daily work and for wasm releases; LLVM `-O3` for native releases. With `-O3`, `ffmpeg` and `ffprobe` for x86-64 Linux have all of their code three times, the other two from LLVM for processors with SSE4.2 and with AVX2, that one with vectors of 256 bits, and choose when they start (`also` in their `tasks.silk`). A small wasm module is smallest from Direct with `-Os` |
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
apps/ffmpeg, apps/ffprobe, apps/web
apps/player         a small wasm module that plays WAV: the pattern for modules with one purpose
apps/npm            the package for pages: a module for MP4, WebCodecs, a player
apps/play           a page that plays a file with it
apps/seek           the program that FATE seeks with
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
const LINKED: [2]ComponentSet = { forReading(av_wav.components()), forReading(av_pcm.components()) }
const PARTS: PlayerParts = playerParts(LINKED[..])
```

`apps/player` is this program for wasm. It has 175,762 bytes (63,569 with gzip). [TESTING.md](TESTING.md#sizes) has other modules, such as one of 1.6 MB for MP4 with H.264 and AAC, and what is in this one.

### What keeps a module small

A linker drops what nobody names. A function that every program calls therefore must not name what only some of them need:

1. **A driver names no parser, filter, reader of tags, converter or format.** It takes a table of functions, each of them optional: `DecodeParts`, `DemuxParts`, `PlayerParts`, `PageParts`. A `const fn` with the name of the table
   (`playerParts(sets)`) fills it when the program is compiled, from what the listed components need: no component with a parser, no driver of parsers. A program that only knows its components while it runs takes `EVERY_PLAYER_PART`
   and the like. What a driver does only for some components gets a field in such a table and a condition in its `const fn`.
2. **A module that only reads says so.** `forReading(set)` leaves out encoders and muxers, and with them their options and their texts: 62 KB for WAV and PCM.
3. **Tables that every program has contain numbers.** The names of codecs, of kinds of side data and of colors, the long descriptions and the texts of enums are in tables of their own, behind the function that gives the name.
   Nothing in a driver may call such a function, also not for the text of an error.
4. **What the headers say needs no look at the packets.** `look = .None` in `PlayerParts` leaves out `findStreamInfo`. For WAV that saves 15 KB more. The function that chooses the parts keeps it, since a file with a wrong header is played differently without it.
5. A player skips ID3 tags. One that shows them sets `demux.tags` to `ID3_READER` of `av_tags`.
6. Direct with `-Os` gives the smallest modules: a seventh less than `-O3`.
7. **A table of kernels is all or nothing.** Who calls `compareDsp()` for one function links every one of its functions with what they need. The concealment of H.264 did, and brought the transforms of Snow; now it names `SAD_16`.

A module that grows by more than a few hundred bytes for a component that it does not list has broken one of these rules. `silk build` in `apps/player` shows it.

A package gives its descriptors as one list. `av_audio_es_formats` also exports each of them, so a program can name `AAC_DEMUXER` alone and leave out FLAC. The others do not yet.

## 5. From file to frame

1. `findFormat` looks behind any ID3 tags and asks each `probe`, with FFmpeg's rules: the best score wins, a tie finds nothing.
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
4. A decoder may keep a picture that is most likely left out (`PACKET_LATE`) without a task, in `VideoFrame.later`. Whoever needs it, the output or a picture that refers to it, brings the work along. While
   packets have no task, the driver takes more of them (`UnderWay.Most`), unless an output ends before its input: then damage behind its end must not count more than in C.

So there is no second decoder context for each thread and no `update_thread_context`. The decoder itself needs no lock, and the compiler checks what goes to another thread.
A picture is only writable through its writer, and only readable through `plane(i, rows, waiter)`, which waits first. When a writer goes away, after an error too, the picture counts as finished, as with
`ff_thread_report_progress(INT_MAX)`.

How the four large codecs fit. This was read from their C code. Programs with the shape of the H.264 and the HEVC row, without the codecs, were run ([section 10](#10-signatures-of-the-shared-packages)). H.264, HEVC and VP9 have since been ported in this way; VVC was not tried:

| Codec | How C does it | Here |
| --- | --- | --- |
| H.264 | `ff_thread_finish_setup` once the header of the last slice that the next packet depends on is read. Rows are reported behind the loop filter, for each field alone. Direct prediction reads motion of the other picture | `begin` parses all slice headers of the packet. `Picture.startFields` gives a writer for each field, which can come in two packets. Motion is a `Table` with its own progress |
| HEVC | Setup ends after the first slice header and the reference sets. Reports rows minus those that the filters still change. `mvs.c` waits for motion of the picture in the same place. WPP and tiles with `execute2` | The same. Motion and pixels can have separate progress. Rows of WPP are a `forEach` inside the task, which wait for each other with `Progress`, and write through `SharedPlane` or `Bands` |
| VP9 | If probabilities adapt, the next frame needs those counted in this one. With frame threads C then reads all symbols in a first pass, adapts, ends the setup, and reconstructs in a second pass. The segment map and the motion of the frame before are awaited by rows | The first pass is in `begin`, and its blocks and coefficients move to the task. Else, everything is in the task. The two maps are `Table`s |
| VVC | One decoder with a task for each CTU and stage, and `VVCProgress` with one counter for motion and one for pixels | One task for each picture, with the stages as jobs. `Table` for motion and `Picture` for pixels are the two counters |

Threads inside one picture are `forEach(env.jobs, n, &job)`, in both kinds of decoder. A task can use it too: an executor lets a thread that waits for its own jobs do them.
`transcode` turns frame threads on when the program lends more than one thread, as the command line of FFmpeg does.

C decodes sound one packet after the other. Here a decoder whose descriptor has `ahead` can have its packets before their turn, in chunks of about a millisecond
of work: `ahead.silk` in `av_codec`. A frame of FLAC needs no other one, and one of MP3 a few in front of it, so each chunk has a decoder of its own. Where that is not sure, and
always for AAC and Opus, a chunk goes on with the decoder of the chunk before it, which still leaves the graphs and the encoders a thread for themselves. Messages and errors wait
for the turn of their packet. `Session.read` reads the packets, and only from a file with a size and a single stream that is decoded. With one thread nothing of this happens.

Work that needs what the work before it left goes through `Turns` in `av_core`, which keeps one thread busy with it: chunks of AAC and Opus, and the batches of frames that
`aresample` converts beside its graph when the rate changes. Those are always three batches behind what comes in, so the order of the frames says nothing about the threads.
A filter may only keep frames back like this when `Env.mayWait` says so, which a graph allows with `allowWaiting`. Whoever drops such a graph before its sources end calls `settle` first.

### What is frozen

`Decoder`, `StepDecoder`, `Encoder`, `Parser`, `PacketFilter`, `Demuxer`, `Muxer`, `Filter`, `FrameFilter`, their descriptors, and the drivers around them are frozen: a change needs a commit of its own that moves all callers. Each of them has
carried real components that were compared with C, and what the comparison found was repaired in drivers and not in the interfaces. A field with a default can be added to a descriptor at any time.

`StepDecoder` was left open until H.264 decoded with several threads. It does, with frame threads, slice threads and one thread, needed no change of the interface, and gave the pictures of C in every whole file, so it is frozen since
milestone 2. HEVC and VP9 use it too, with frame threads and slice threads, and needed no change of it. VVC has not been tried: a change that it needs is a commit of its own like any other.

Frozen but tried little: `TimeFinder` has one real user, the demuxer of FLAC. `check` of a muxer is used by MP4, Matroska, LATM, IVF, MCC and raw H.264 and HEVC, the index and `makeRoom` by MP4 and Matroska with their index in front.

### What is still open

The end of [section 10](#10-signatures-of-the-shared-packages) lists what is missing and how it can be added. Changes to these interfaces are made in one place and by one person at a time, and move all components with them.

## 6. WebAssembly

`apps/web` builds three modules from one source: the default one, one without SIMD, and one from LLVM, which is faster at most long jobs, starts later and takes 17 minutes to build. With the compiler 13290 its stack is too small for large pictures ([`wasm_llvm_stack`](COMPILER.md)). All import ten functions: open, close, list, size, read, write, rewrite, log, the time, and random bits, which a muxer needs for `creation_time=now`, the numbers of segments, and the first counters of encrypted tracks (`Moment` of `av_media`). They were run in node and in Chrome.
`apps/player` builds one that only plays, and only WAV. `apps/web/av.mjs` loads all of them.

- `Module.run(args, inputs)` is the command line on files in memory or behind a URL. `Module.open(input)` gives a `Player` that returns pictures as planes of bytes and sound as `Float32Array`s, and seeks.
- `fromUrlSync` reads with synchronous range requests, in a worker. `fromUrl` and `fromBlob` are asynchronous and need JSPI.
- An output of `run` is a file in memory, `-` too. So a muxer can go back in it, where the native program writes to a pipe: Matroska on `-` has its sizes and its index on wasm and not on native.
- An error of a component is a `MediaError`. A panic is a `WebAssembly.RuntimeError` and ends the instance; load the module again. No panic is known.

### The package for pages

`apps/npm` is an ES module with types and no dependencies. Its [README](../apps/npm/README.md) says how it is used. The parts:

- `src/main.silk` makes `mp4.wasm` from `av_wasm.openTracks`. A page asks for the streams of a file, selects a picture and a sound stream, and takes each as packets, for WebCodecs, or as frames of the port.
  Each kind has a demuxer of its own in the same instance, over one cache of the source, so neither waits for packets of the other, and a seek of one leaves the other alone.
- `source.js` turns bytes, a `Blob`, a URL or a function of the page into blocking reads with a cache of 16 MB. With JSPI reads suspend the module and URLs are read ahead. Without it a worker reads a `Blob` with
  `FileReaderSync` and a URL with synchronous requests; a function of the page then needs `SharedArrayBuffer`.
- `decoders.js` has two decoders with the same interface, the port's and WebCodecs. `configure` gets the `avcC` or AudioSpecificConfig as the demuxer gives it. The browser returns pictures under the time of their packet;
  the times of sound are computed as FFmpeg does, since WebCodecs does not cut the start and end that a file marks as no sound.
- `engine.js` runs in a worker and has the change of decoders: when WebCodecs stops, the same session goes on with frames from the last key frame, and what the page has already is left out.
- Planes are copied once, out of the memory of the module, since that can grow and move under a view. The buffer then travels to the page and back without a copy. A `VideoFrame` is never copied.
- `player.js` starts each piece of sound at its place on an `AudioContext` and shows the picture whose time is heard. `render.js` turns YUV into RGB in a WebGL shader, with the matrix and range of the file.

`apps/web/out/av.wasm` has the same exports, so it can be given to `open` as `module`.

## 7. What FFmpeg does not have itself

FFmpeg 9.1 has no software decoder of its own for AV1, and no encoder of its own for H.264, HEVC, AV1, VP8, VP9, MP3, WebP, Theora and others. They come from other libraries. So a full port of FFmpeg alone does not give the same formats.

1. **AV1 decoder:** a port of dav1d, in tier 1. Two C decoders agree on the references in `tests/fate/refs-extra/av1`.
2. **Encoders:** optional native bindings to the C libraries, and WebCodecs in browsers. Then ports, each a project of its own, first MP3 and WebP.
3. **Hardware** adds speed and no formats. Native only, after tier 3.

Bindings and hardware have no packages yet. They are in `inventory/work.json` with the tiers `X` and `H`. The licences of dav1d, LAME and libwebp must be read before that work starts.

## 8. Risks

| Risk | What we do |
| --- | --- |
| The interfaces fit small codecs but not VVC | Section 5 says how it fits. H.264 in milestone 2, HEVC and VP9 in milestone 3 were the tests of `StepDecoder`, and passed |
| More than about 6 workers gain nothing while each waits for its dependencies | Freeze signatures of `core` first; give codecs recorded packets instead of a demuxer |
| A codec passes FATE and is wrong elsewhere | Comparison with the C function on random and damaged input; many components have no case in FATE at all |
| Speed of a whole decoder with vectors is unknown | FFV1 and FLAC are as fast as C without assembly ([TESTING.md](TESTING.md#speed-of-decoding-whole-files)). H.264 and AAC need 0.7 to 1.3 times the time of C, also without assembly, and [HEVC, VP9, Opus and MP3](TESTING.md#speed-of-milestone-3) 0.5 to 0.9 times. How far vectors go is for milestone 4 |
| Browser modules grow without anybody noticing | Known now: 1.5 MB for MP4 with H.264 and AAC, 0.6 MB with gzip, and 0.8 MB for WebM with VP9 and Opus. The largest part is `av_dsp.h264_qpel`, 405 KB in a build with LLVM, with functions of its own for each depth from 8 to 14 bits. A limit for each published module |
| Changes of Silk break the port | One compiler version for everybody, updated on purpose |
| AArch64, macOS, Windows, Firefox and Safari | Nothing here ran there yet |

## 9. Many people at once

Porting a package changes that package and nothing else. All lists hold every package from the start, `tests/conformance` runs the tests of all packages in one program, and
no file says how many packages are done. In a trial, ten branches each gave code, a component and a test to one stub and ran the scaffold script: 10 of 10 merged, all ten tests
ran, and all ten components were in the program. The first layout of this repository had the list of tests and the state of packages in shared files, and 1 of 10 merged.

What still has to wait for something else:

- **Core.** `av_core`, `av_bits`, `av_dsp`, `av_tx`, `av_hash`, `av_codec`, `av_demux`, `av_mux`, `av_graph`, `av_resample`, `av_scale` and the tags of `av_riff` have code, and [section 10](#10-signatures-of-the-shared-packages) has their signatures.
  The rest of `packages/core` is empty, `scaffold.py --status` says which. A family that needs one of those waits for it.
- **Other families.** These packages of tier 1 are not started and need nothing that is missing: `av_av1`, `av_vvc`, `av_dca`, `av_cbs_h266`, `av_aiff_caf` and `av_net_http`. The others wait for one of them or for other packages.
- **Shared samples.** `tools/reference/samples.py` and `tests/samples/index` are one list for all formats. Use cases of FATE instead of new samples there.

## 10. Signatures of the shared packages

These are frozen: what is here changes only in a change of its own, with all callers. Adding is fine at any time. The comments in the sources say what each promises and which C function it is;
`silk build --all` compiles everything that a facade exports. `self` stands for `&Self` or `&mut Self`.

They were tried before they were frozen. Small programs with the shape of an H.264 decoder (two fields, slices side by side, motion of the reference picture, concealment), an HEVC decoder (rows two blocks behind each
other, 8 and 16 bits from one source), an AAC decoder, an MP4 demuxer and muxer with the index in front, and an overlay filter were written against them, and ran with four threads and with none. They decode nothing real: what a
codec needs beyond its shape will still turn up.

### Samples: `av_core`

```silk
pub struct PlaneLayout { first: usize, stride: isize, width: usize, height: usize }
pub fn fits(self, len: usize) -> bool
pub fn flipped(self) -> Self
pub fn field(self, parity: u32) -> Self

// Plane<'a, T>: to read, any number at once. PlaneMut<'a, T>: to write, one owner. Both have width, height and stride.
pub fn over(data: &'a [T], layout: PlaneLayout) -> Option<Self>
pub fn row(self, y: usize) -> &'a [T]
pub fn block(self, x: usize, y: usize, width: usize, height: usize) -> Option<Plane<'a, T>>
pub fn flat(self) -> Flat<'a, T>                             // { data, at, stride }: what the functions of av_dsp take
pub fn split(self: Self, y: usize) -> PlanePair<'a, T>       // { upper, lower }
pub fn intoFlat(self: Self) -> FlatMut<'a, T>
pub fn intoShared(self: Self) -> SharedPlane<'a, T>
pub fn asPlane(self) -> Plane<T>
pub fn fill(self, v: T)

// SharedPlane<'a, T>: several threads write different parts of it. Copy, Send and Sync; each access is unsafe.
pub unsafe fn flat(self) -> FlatMut<'a, T>
pub unsafe fn block(self, x: usize, y: usize, width: usize, height: usize) -> Option<PlaneMut<'a, T>>
pub unsafe fn row(self, y: usize) -> &'a mut [T]

// Bands<'a, T>: the same without unsafe, when each thread has rows of its own. At most MOST_BANDS.
pub fn new(plane: PlaneMut<'a, T>, count: u32) -> Option<Self>
pub fn take(self, i: u32) -> Option<Band<'a, T>>             // { rows, first }

// VideoFrame, AudioFrame, FramePool
pub fn plane<T>(self, i: u32) -> Option<Plane<T>>
pub fn planeMut<T>(self, i: u32) -> Option<PlaneMut<T>>
pub fn planesMut<T>(self) -> Option<PlanesMut<T>>            // all four, or none when planes overlap
pub fn take(self, i: usize) -> PlaneMut<'a, T>               // of PlanesMut
pub fn samplePlanes<T>(self) -> Option<Plane<T>>             // a row for each channel, or one for packed samples
pub fn samplePlanesMut<T>(self) -> Option<PlaneMut<T>>
pub fn own(self, a: SyncAllocRef) -> Result<void, Error>     // av_frame_make_writable
pub fn get(self, a: SyncAllocRef, format: PixelFormat, width: u32, height: u32) -> Result<VideoFrame, Error>
```

### Pictures and tables that others wait for: `av_core`

```silk
// Picture
pub fn start(a: SyncAllocRef, f: VideoFrame) -> Result<NewPicture, Error>              // { picture, writer }
pub fn startFields(a: SyncAllocRef, f: VideoFrame) -> Result<NewFieldPicture, Error>   // { picture, writers }
pub fn complete(a: SyncAllocRef, f: VideoFrame) -> Result<Self, Error>
pub fn plane<T>(self, i: u32, rows: u32, w: &dyn Waiter) -> Option<Plane<T>>
pub fn field<T>(self, parity: u32, i: u32, rows: u32, w: &dyn Waiter) -> Option<Plane<T>>
pub fn await(self, w: &dyn Waiter)
pub fn finish(self) -> Option<VideoFrame>

// PictureWriter. A writer that goes away has finished its picture.
pub fn plane<T>(self, i: u32) -> Option<PlaneMut<T>>
pub fn planes<T>(self) -> PlanesMut<T>
pub fn shared<T>(self, i: u32) -> Option<SharedPlane<T>>
pub fn planeAsIs<T>(self, i: u32) -> Option<Plane<T>>
pub fn report(self, rows: u32, w: &dyn Waiter)

// Table<T> and TableWriter<T>: motion vectors, segment maps. The writer has plane, row, shared, planeAsIs and report.
pub fn start(a: SyncAllocRef, width: usize, height: usize, first: T) -> Result<NewTable<T>, Error>
pub fn startFields(a: SyncAllocRef, width: usize, height: usize, first: T) -> Result<NewFieldTable<T>, Error>
pub fn plane(self, rows: u32, w: &dyn Waiter) -> Plane<T>
pub fn field(self, parity: u32, rows: u32, w: &dyn Waiter) -> Plane<T>
pub fn row(self, y: usize, w: &dyn Waiter) -> &[T]

// Progress, for rows inside one picture
pub fn report(self, rows: u32, w: &dyn Waiter)
pub fn await(self, rows: u32, w: &dyn Waiter)

pub fn forEach<J: Job>(jobs: &dyn Executor, count: u32, job: &J)
pub fn forEachOf<S: Sync>(jobs: &dyn Executor, count: u32, state: &S, run: *fn(&S, u32, u32))   // run may be generic
```

Jobs begin in the order of their indexes, so a job may wait for one with a lower index and for no other.

### Components: `av_core`

```silk
interface Decoder {
  fn params(self) -> &mut CodecParams
  fn decode(self, env: &Env, packet: &Packet, data: Padded, out: &mut dyn FrameSink) -> Result<usize, Error>
  fn drain(self, env: &Env, out: &mut dyn FrameSink) -> Result<void, Error>
  fn flush(self)
}
interface StepDecoder {
  fn params(self) -> &mut CodecParams
  fn begin(self, env: &Env, packet: &Packet, out: &mut dyn StepSink) -> Result<void, Error>
  fn drain(self, env: &Env, out: &mut dyn StepSink) -> Result<void, Error>
  fn flush(self)
}
interface StepSink {
  fn task(self, t: AnyTask) -> Result<void, Error>
  fn picture(self, p: Picture) -> Result<void, Error>        // only when all tasks that write it are given, now or before
  fn frame(self, f: Frame) -> Result<void, Error>
}
interface DecoderTask { fn run(self, env: &Env) -> Result<void, Error> }

interface Encoder {
  fn params(self) -> &CodecParams
  fn encode(self, env: &Env, f: &Frame, out: &mut dyn PacketSink) -> Result<void, Error>
  fn drain(self, env: &Env, out: &mut dyn PacketSink) -> Result<void, Error>
}
interface Parser {
  fn parse<'a>(self: &'a mut Self, a: SyncAllocRef, state: &mut ParserState, params: &mut CodecParams, data: Padded<'a>) -> Result<Parsed<'a>, Error>
}
interface PacketFilter {
  fn params(self) -> &CodecParams
  fn timeUnit(self) -> Rational
  fn filter(self, env: &Env, p: Packet, out: &mut dyn PacketSink) -> Result<void, Error>
  fn drain(self, env: &Env, out: &mut dyn PacketSink) -> Result<void, Error>
  fn flush(self)
}

interface Demuxer {
  fn next(self, env: &Env, file: &mut Container, io: &mut Reader) -> Result<Option<Packet>, Error>
  fn seek(self, env: &Env, file: &mut Container, io: &mut Reader, stream: u32, time: i64, mode: SeekMode) -> Result<Option<i64>, Error>
}
interface Muxer {
  fn begin(self, env: &Env, file: &Container, out: &mut Writer) -> Result<void, Error>
  fn packet(self, env: &Env, file: &Container, p: &Packet, out: &mut Writer) -> Result<void, Error>
  fn end(self, env: &Env, file: &Container, out: &mut Writer) -> Result<void, Error>
}
// A muxer that hands packets on, made with AnyMuxer.taking: the only owner of a packet can change its data in place
interface PacketTaker {
  fn take(self, env: &Env, file: &Container, p: Packet, out: &mut Writer) -> Result<void, Error>
}
// Bytes that only come about where somebody looks at them, such as the thread that writes them: Buffer.made(a, len, try AnyMaker.new(a, m))
interface Maker {
  fn make(self, out: &mut [u8]) -> bool
}

// Env.files, for demuxers and muxers that open other files by name. env.ownFiles() is an error when the program lends none.
interface Files {
  fn open(self, name: &[u8]) -> Result<AnyInput, Error>                      // AnyInput.get() is an Input
  fn create(self, name: &[u8]) -> Result<AnyOutput, Error>                   // AnyOutput.get() is an Output; call finish() at the end, and hasten() when that is later
  fn has(self, name: &[u8]) -> bool
  fn list(self, folder: &[u8], out: &mut dyn NameSink) -> Result<void, Error>
  fn changedAt(self, name: &[u8]) -> Result<i64, Error>
  fn rename(self, from: &[u8], to: &[u8]) -> Result<void, Error>
}

interface FrameFilter {
  fn formats(self, q: &mut dyn FormatQuery) -> Result<bool, Error>
  fn configure(self, env: &Env, i: u32, links: &mut dyn FilterSetup) -> Result<void, Error>
  fn frame(self, env: &Env, input: u32, f: Frame, pads: &mut dyn Pads) -> Result<void, Error>
  fn finish(self, env: &Env, pads: &mut dyn Pads) -> Result<void, Error>
}
interface Filter {
  fn formats(self, q: &mut dyn FormatQuery) -> Result<bool, Error>
  fn configure(self, env: &Env, i: u32, links: &mut dyn FilterSetup) -> Result<void, Error>
  fn activate(self, env: &Env, pads: &mut dyn Pads) -> Result<void, Error>
}

// What the program gives
interface Input {
  fn size(self) -> Option<u64>
  fn readAt(self, offset: u64, out: &mut [u8]) -> Result<usize, Error>
}
interface Output {
  fn create(self) -> Result<void, Error>
  fn write(self, bytes: &[u8]) -> Result<void, Error>
  fn rewrite(self, offset: u64, bytes: &[u8]) -> Result<void, Error>
  fn isSeekable(self) -> bool
  fn readBack(self, offset: u64, out: &mut [u8]) -> Result<usize, Error>
  fn give(self, b: &Buffer) -> Result<void, Error>          // like write; may keep a share, or copy from the file where b.place() is
  fn makeRoom(self, at: u64, size: u64) -> Result<bool, Error>  // for an index in front: size 0 announces it; false: the Writer moves the data
}
interface Executor {
  fn workers(self) -> u32
  fn start(self, w: AnyWork) -> Option<AnyWork>
  fn waiter(self) -> &dyn Waiter
}

// Writer and SeekIndex, for formats that put their index in front (ff_format_shift_data) or sort it themselves
pub fn makeRoom(self, a: AllocRef, at: u64, size: u64) -> Result<void, Error>
pub fn own(self, a: SyncAllocRef) -> Result<&mut Vec<IndexEntry>, Error>
```

A program owns the inputs and outputs that it knows of and lends them for each call. Image sequences, playlists and lists of files need others that only the component can name. They get them from `Env.files`:

- `av_native.LocalFiles` has the files of a computer. `av_wasm.HostFiles` asks the page: `run(args, files, find)` and `open(source, files, find)` of `av.mjs` take sources by name, and a function that finds the rest, so a page can fetch the segments of a playlist when they are due. With `async` it may answer with a promise.
- A format that opens everything itself has `DEMUXER_NO_FILE` or `MUXER_NO_FILE`, and gets a `NoFile`. `av_demux.opensItself` says so before anything is opened, also when only the name of the input tells the format. A format with a file of its own that opens more of them has `DEMUXER_OPENS_FILES`. A module for a page only has the code for other files when one of these is linked.
- `Files` opens whatever it is asked for. A component that takes names out of a file checks them first, as FFmpeg does with its lists of protocols and extensions.
- `FileOpening.name` and `Container.name` are the names of the input and of the output, for names that are relative to them.

What a file says about itself, since milestone 2:

```silk
// CodecParams: width and height are what is shown, codedWidth and codedHeight what the codec stores. A decoder sets all four with this.
pub fn setSize(self, width: u32, height: u32, lowres: u32, mostPixels: i64) -> Result<void, Error>   // ff_set_dimensions

// Container.groups: AVStreamGroup. GroupKind has the parameters of each kind; GroupEntry is a stream or another group.
pub fn new(a: SyncAllocRef, id: i64, kind: GroupKind) -> Self

// SideList: a piece of side data can have metadata (AVFrameSideData.metadata)
pub fn describe(self, a: SyncAllocRef, kind: K, key: &[u8], value: &[u8]) -> Result<void, Error>

// A demuxer reads tags of ID3 through FileOpening.tags, so that it does not name them. Pictures become streams.
pub struct TagReader { read: *fn(SyncAllocRef, &mut Reader, &mut Dictionary, u64) -> Result<TagExtras, Error>, add: ... }

// An option that is a list: the field is a Vec, and OptionDesc.list has the separator and how many there can be.
pub struct OptionList { separator: u8, least: u32, most: u32 }

// Dates of metadata. `now` comes from the caller, since no component has a clock.
pub fn parseDate(s: &[u8], now: Option<i64>) -> Result<i64, Error>
pub fn setDate(a: SyncAllocRef, to: &mut Dictionary, key: &[u8], time: i64) -> Result<void, Error>
pub fn creationTime(m: &Dictionary, now: Option<i64>) -> Result<Option<i64>, Error>

// Timecode, with the texts and numbers of SMPTE
pub fn new(rate: Rational, flags: u32, start: i32) -> Result<Self, Error>
```

`av_riff` writes the headers of WAV and BMP for every codec (`wavHeader`, `bitmapHeader`). `av_tags` has the tables that the demuxer and the muxer of MOV share and `movLanguage`; `av_matroska_demux` the ids and names for the muxer of
Matroska; `av_mux` `reshapeRows` and `packetPalette` for raw pictures in AVI and MOV.

`AnyDecoder.new` and `AnyDecoder.steps`, `AnyDemuxer.new` and `AnyDemuxer.withFinder`, `AnyFilter.new` and `AnyFilter.active` take the two kinds of a component. The descriptors `DecoderDesc`, `EncoderDesc`, `ParserDesc`,
`PacketFilterDesc`, `DemuxerDesc`, `MuxerDesc` and `FilterDesc` have what C has in `FFCodec` and its relatives.

### Reading bits: `av_bits`

```silk
// Padded<'a> of av_core: data with PADDING readable bytes behind it. Buffer, Packet and Joiner give it.
pub fn from(storage: &'a [u8], len: usize) -> Option<Self>
pub fn after(self: Self, at: usize) -> Self
pub fn first(self: Self, len: usize) -> Self

// BitReader<'a, Order>, Order is BigEndian or LittleEndian. CachedReader (bitstream.h) has the same names for reading.
pub fn new(data: Padded<'a>) -> Result<Self, Error>
pub fn ofBits(data: Padded<'a>, bits: u32) -> Result<Self, Error>
pub fn read(self, n: u32) -> u32                              // 1 to CACHE_BITS; readOrZero from 0, readLong to 32, read64 to 64
pub fn readBit(self) -> u32
pub fn show(self, n: u32) -> u32
pub fn skip(self, n: u32)
pub fn left(self) -> i32                                      // below 0 when more was read than there is
pub fn readVlc(self, table: &[VlcEntry], bits: u32, depth: u32) -> i32
pub fn readUe(r: &mut BitReader<BigEndian>) -> Result<u32, Error>
pub fn readSe(r: &mut BitReader<BigEndian>) -> i32

// Vlc. Column.of takes a slice of 8, 16 or 32 bit numbers, Column.counted gives the numbers from 0 on.
pub fn fromLengths(a: SyncAllocRef, bits: u32, lengths: Column, symbols: Column, offset: i32, flags: u32) -> Result<Self, Error>
pub fn table(self) -> &[VlcEntry]

// CabacDecoder<'a>, RangeDecoder<'a> (RangeReader<'a> is one without its tables, for hot loops)
pub fn new(data: Padded<'a>) -> Result<Self, Error>
pub fn read(self, state: &mut u8) -> u32
pub fn readBypass(self) -> u32
pub fn readEnd(self) -> bool
pub fn skipBytes(self, n: usize) -> Option<Padded<'a>>        // PCM blocks: the bytes, and the decoder starts again behind them
pub fn new(data: Padded<'a>, states: &RangeStates) -> Self

// For decoders whose C file has UNCHECKED_BITSTREAM_READER: reading goes on behind a damaged unit, up to the padding of `data`, which can have
// more units behind this one. NalUnits.cleanLen() of av_headers says how far they go.
pub fn unchecked(data: Padded<'a>, bits: u32) -> Result<Self, Error>     // BitReader
pub fn unchecked(data: Padded<'a>, len: usize) -> Result<Self, Error>    // CabacDecoder
pub fn readSliceEnd(self) -> bool
```

`BitWriter`, `ByteReader`, `ByteWriter`, `CabacEncoder` and `RangeEncoder` have the same verbs with `put`; those of bytes are called `byte`, `le16`, `be32`, as in `Reader` and `Writer`, and with a `u` behind them they do not check.

### Kernels: `av_dsp`, `av_tx`, `av_hash`

```silk
// A kernel takes a slice, the place in it, and a signed stride: the parts of `flat()`.
pub type H264QpelFn<P> = *fn(&mut [P], usize, &[P], usize, isize)
pub fn h264QpelDsp8() -> H264QpelDsp<u8>
pub fn h264QpelDsp16(bits: u32) -> Option<H264QpelDsp<u16>>
pub fn h264ChromaDsp8() -> H264ChromaDsp<u8>
pub fn videoDsp8() -> VideoDsp<u8>
pub fn idctDsp8(algorithm: IdctAlgorithm, lowres: u32) -> IdctDsp<u8>
pub fn floatDsp<T>() -> VectorDsp<T>                          // f32 and f64
pub fn fixedDsp() -> VectorDsp<i32>
pub fn scaleDsp<T>() -> ScaleDsp<T>
pub fn sineWindow(out: &mut [f32])
pub fn kbdWindow(out: &mut [f32], alpha: f32)

// Concealment. The decoder implements Concealable with the planes of its writer and its prediction.
pub fn new(a: SyncAllocRef, settings: ConcealSettings) -> Result<Self, Error>
pub fn start(self, known: bool)
pub fn addSlice(self, startX: i32, startY: i32, endX: i32, endY: i32, flags: u8)

// Transform<S>, S is f32, f64 or i32. asComplex and asSamples look at the same numbers as pairs or one by one.
pub fn new(a: SyncAllocRef, kind: TransformKind, isInverse: bool, len: usize, scale: f64, flags: u32) -> Result<Self, Error>
pub fn run(self, out: &mut [S], input: &[S], stride: usize) -> Result<void, Error>
pub fn runInPlace(self, data: &mut [S], stride: usize) -> Result<void, Error>

// Hash, Hmac, CrcTable, ciphers
pub fn new(kind: HashKind) -> Self
pub fn update(self, data: &[u8])
pub fn finish(self) -> Digest
pub fn crc(id: CrcId, start: u32, data: &[u8]) -> u32
pub fn new(key: &[u8]) -> Result<Self, Error>
pub fn decryptCbc<C: BlockCipher>(cipher: &C, data: &mut [u8], iv: &mut [u8])
```

All kernels of a package follow these forms, for each block size and depth that C has. In `H264QpelFn` both sides have one stride, as in C, so a block that was completed at an edge goes to a buffer with the stride of the picture.

### Drivers

```silk
// Decoding, Demuxing and Player. The parts are those of section 4. Decoding also takes the unit of the times of the packets,
// Demuxing where the file begins in the input.
pub fn new(env: &Env, sets: &[ComponentSet], parts: &DecodeParts, desc: &'static DecoderDesc, params: &CodecParams, unit: Rational,
           settings: DecodeSettings, options: &mut Dictionary) -> Result<Self, Error>
pub fn new(env: &Env, sets: &'static [ComponentSet], parts: &DemuxParts, desc: &'static DemuxerDesc, input: &mut dyn Input, start: u64,
           name: &[u8], settings: DemuxSettings, options: &mut Dictionary) -> Result<Self, Error>
pub fn open(env: &Env, sets: &'static [ComponentSet], parts: &PlayerParts, input: &mut dyn Input, name: &[u8],
            settings: PlayerSettings) -> Result<Self, Error>

// av_codec: Decoding, Encoding, FilterChain, Joiner
pub fn packet(self, env: &Env, packet: &Packet, out: &mut dyn FrameSink) -> Result<void, Error>
pub fn drain(self, env: &Env, out: &mut dyn FrameSink) -> Result<void, Error>
pub fn frame(self, env: &Env, f: &Frame, out: &mut dyn PacketSink) -> Result<void, Error>
pub fn filter(self, env: &Env, p: Packet, out: &mut dyn PacketSink) -> Result<void, Error>
pub fn join<'a>(self: &'a mut Self, next: Option<i32>, data: Padded<'a>) -> Result<Option<Padded<'a>>, Error>

// av_demux, av_mux
pub fn findFormat(a: SyncAllocRef, sets: &[ComponentSet], input: &mut dyn Input, name: &[u8]) -> Result<Found, Error>
pub fn findStreamInfo(d: &mut Demuxing, env: &Env, input: &mut dyn Input) -> Result<void, Error>
pub fn next(self, env: &Env, input: &mut dyn Input) -> Result<Option<Packet>, Error>
pub fn seek(d: &mut Demuxing, env: &Env, input: &mut dyn Input, stream: Option<u32>, time: i64, mode: SeekMode) -> Result<void, Error>
pub fn begin(self, env: &Env, output: &mut dyn Output) -> Result<void, Error>
pub fn packet(self, env: &Env, output: &mut dyn Output, given: Packet) -> Result<void, Error>
pub fn end(self, env: &Env, output: &mut dyn Output) -> Result<void, Error>

// av_graph: Graph and FrameSync
pub fn addSource(self, name: &[u8], format: &Link) -> Result<u32, Error>
pub fn addSink(self, name: &[u8], kind: MediaKind, takes: &SinkFormats) -> Result<u32, Error>
pub fn addFormat(self, name: &[u8], kind: MediaKind, takes: &SinkFormats) -> Result<u32, Error>   // `format` in front of a sink, for programs without the filter
pub fn addFilter(self, d: &'static FilterDesc, name: &[u8], options: &mut Dictionary) -> Result<u32, Error>
pub fn parseFilters(g: &mut Graph, text: &[u8]) -> Result<OpenPads, Error>
pub fn setConverterOptions(self, scale: &[u8], resample: &[u8]) -> Result<void, Error>            // for each `scale` and `aresample` that the graph adds
pub fn configure(self, env: &Env) -> Result<void, Error>
pub fn push(self, env: &Env, source: u32, frame: Frame) -> Result<bool, Error>
pub fn pull(self, env: &Env, sink: u32, mayRun: bool) -> Result<Pulled, Error>
pub fn forTwo(a: SyncAllocRef, main: Rational, second: Rational, unit: Rational, options: &SyncOptions) -> Result<Self, Error>
pub fn advance(self, pads: &mut dyn Pads) -> bool
pub fn get(self, i: u32) -> Option<&Frame>
pub fn done(self)

// av_scale: Scaler, `sws_scale_frame`. `out` says with its size, format and colors what it shall be.
pub fn new(options: ScaleOptions) -> Self
pub fn run(self, a: SyncAllocRef, from: &VideoFrame, out: &mut VideoFrame) -> Result<void, Error>

// av_resample: Resampling, `SwrContext`. convertFrame alone changes samples and nothing else, and links less.
pub fn new(a: SyncAllocRef, options: &ResampleOptions) -> Result<Self, Error>
pub fn mapped(a: SyncAllocRef, options: &ResampleOptions, matrix: Option<Matrix>, map: Option<[64]i32>) -> Result<Self, Error>
pub fn convert(self, out: &mut AudioFrame, from: &AudioFrame) -> Result<u32, Error>
pub fn finish(self, out: &mut AudioFrame) -> Result<u32, Error>
pub fn delay(self, base: i64) -> i64
```

**Side data of a stream**, such as a display matrix or the light of a screen, goes to the frames of a graph and from its output to the encoder and the muxer: `sidesOfStream` and `describeStream` of `av_core` move it between the two
kinds of lists. A filter that makes a piece of it wrong, as `scale` does with some, sets its flag in `Link.lostSides`, and `Graph.sourceOf(sink)` says which input the rest comes from.

**Filters that convert.** A graph puts `scale`, `aresample` or `premultiply_dynamic` between filters that do not agree, when the program has them, and refuses the graph when it does not.
A filter whose links change while frames flow, as those of `scale` do, tells its neighbors with `Pads.setInput` and `Pads.setOutput`: two filters share the link between them, as in C.
An encoder that takes pictures of any size has `ENCODER_ANY_SIZE`. All others refuse a picture that is not like the first one.

### What can be added without a change to these

| Missing | How it fits |
| --- | --- |
| Muxers with an order of packets of their own (`interleave_packet`), and flushing one | A field in `MuxerDesc` with a default, and an interface of its own |
| What an encoder takes, when that depends on its other options (MJPEG with `-strict`, chroma locations of MPEG-2) | `EncoderDesc` has fixed lists. A function in it with a default that is asked first |
| Sound frames from a pool, pictures with room around them | `BufferPool` and `VideoFrame.over` exist; a pool on top of them |
| Pictures of hardware | Not planned before tier 3 |
