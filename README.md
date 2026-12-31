# silk-ffmpeg

A port of [FFmpeg](https://ffmpeg.org) 9.1 to [Silk](https://github.com/silk-lang/silk): the same formats, in packages that can be used one by one, natively and in WebAssembly.

**Milestones 5 and 6 are complete, and Milestone 7 (legacy tier 4) is underway.** It reads and writes MP4, MOV, Matroska, WebM, MPEG-TS, Ogg, AVI, FLV/SWF/AVM2/KUX, MXF, ASF, NUT/GXF, HLS/DASH, AIFF/CAF/AU/W64, and older/legacy audio and image formats; decodes H.264, HEVC, VP8, VP9, AV1, VVC, MPEG-1/2/4, H.263/H.261, WMV/VC-1, ProRes, DNxHD, RealVideo (RV10–RV60), Indeo 3/4/5, SVQ1, MSS1/MSS2, QTRLE/Cinepak/FlashSV/PSD/TSCC2/FITS/AMV/MXPEG/SMVJPEG/SP5X/THP/RTV1/TXD/VBN, AAC, MP3, Opus, Vorbis, AC-3/E-AC-3, DTS/DTS-HD, TrueHD/MLP, WMA/XMA1/XMA2, ATRAC, QDM2/QDMC/RALF, TwinVQ/MetaSound, FLAC, ALAC, TTA, WavPack, APE, Speex/EVRC/QCELP/AMR/G.722/G.726/G.729, 80+ ADPCM/DPCM codecs, JPEG/JPEG2000/EXR/TIFF/PNG/GIF/WebP, and subtitles; scales, resamples, and runs 377 LGPL filters (plus 30 optional GPL filters in `packages/gpl/filters`); and speaks HTTP/HTTPS, TCP/UDP/TLS, RTMP/MMS, and local protocols natively and in a page (local network protocols are native). **It has no encoder for H.264, HEVC, VP9 or MP3**, which FFmpeg does not have itself either, and says so when asked.
A page plays MP4 or WebM with the package in [apps/npm](apps/npm/README.md), through WebCodecs or a module of 1.6 MB (`mp4.wasm`, `1,638,804` bytes, `618,923` gzip) or 1.4 MB (`webm.wasm`, `1,401,385` bytes, `494,230` gzip).
What works gives what FFmpeg gives, bit for bit; [docs/TESTING.md](docs/TESTING.md) says how that was compared, and what differs.

## What works

| | |
| --- | --- |
| Demuxers | 241: MP4/MOV/HEIF/AVIF, Matroska/WebM, MPEG-TS/PS/VOB/DV, Ogg, AVI, FLV/SWF/KUX, MXF, ASF, NUT/GXF, RealMedia/WTV, HLS, IAMF, WAV/AIFF/CAF/AU/W64/VOC, FLAC/APE/TTA/WavPack/SHN/TAK/MPC/QOA/OSQ/DSS, AC-3/E-AC-3/AC-4/DTS/MLP/TrueHD/MP3/ADTS/LOAS/AMR/G.723.1/G.729/GSM/iLBC, 40 raw picture pipes, 23 subtitle formats, and 21 legacy audio/media demuxers (`av_legacy_formats`) |
| Muxers | 163: MP4/MOV/fragments, Matroska/WebM/DASH chunks, MPEG-TS/PS/VOB/DV, Ogg, AVI, FLV/SWF/AVM2, MXF, ASF, NUT/GXF, HLS/DASH/Smooth/Segment/FIFO, IAMF, WAV/AIFF/CAF/AU/W64/VOC, FLAC/TTA/WavPack/MP3/ADTS/LATM/AC-4/AMR/iLBC/Codec2/OMA/IRCAM/SoX/FITS, `a64`/`aea`/`astc`, 11 subtitle formats, and `framecrc`/`crc`/`md5`/`framemd5`/`framehash`/`hash`/`streamhash`/`uncodedframecrc` |
| Decoders | 392: H.264, HEVC, VP8/VP9, AV1 (single-threaded, from `dav1d` 1.5.3), VVC (single-layer), MPEG-1/2/4, H.263/H.261, WMV1/2/3 & VC-1, ProRes, DNxHD, DV, FFV1, Dirac/VC-2, Snow, HuffYUV, RV10–RV60, Indeo 3/4/5, SVQ1, MSS1/MSS2, Sanm, Cinepak/QTRLE/RPZA/SMC/MSVideo1/MSRLE/FlashSV/1/2/Fraps/TSCC/TSCC2/PSD/FITS/RTV1/TXD/VBN/legacy video (33 codecs); AAC/HE-AAC/xHE-AAC/LATM, MP1/2/3, Opus, Vorbis, AC-3/E-AC-3, DTS/DTS-HD, MLP/TrueHD, WMA1/2/XMA1/XMA2, ATRAC1/3/3+/9, QDM2/QDMC/RALF, RealAudio, TwinVQ/MetaSound, Speex/EVRC/QCELP/AMR/G.722/G.726/G.729/iLBC/G.723.1/GSM/Siren, 80+ ADPCM/DPCM codecs, FLAC/ALAC/TTA/WavPack/APE/OSQ/QOA/DSS-SP/Bonk/BinkAudio/HCA/InterplayACM/WaveSynth; JPEG/JPEG-LS/JPEG2000/AMV/MXPEG/SMVJPEG/SP5X/THP/EXR/TIFF/PNG/APNG/GIF/WebP/DPX/BMP/PCX/SGI/XBM/XPM/XWD/FITS; text/bitmap subtitles (all 25/25 in `av_text_subtitles`) |
| Encoders | 160: FFV1, MPEG-1/2/4, H.263/H.261, WMV1/2, ProRes, DNxHD, DV, Dirac/VC-2, Snow, HuffYUV, SVQ1, JPEG/JPEG-LS/JPEG2000/EXR/TIFF/PNG/APNG/GIF/WebP/FITS/WBMP/AliasPix/QTRLE/MSRLE/FlashSV/PCX/SGI/XBM/XWD/VBN; AAC, MP2, Opus, Vorbis, AC-3/E-AC-3, FLAC, ALAC, TTA, WavPack, Nellymoser, AMR, G.722/G.726/ADPCM/DPCM, DFPWM, RoQ-DPCM, PCM; text and bitmap subtitles. **None for H.264, HEVC, VP8, VP9, MP3 and WebP**: FFmpeg takes those from other libraries |
| Parsers, bitstream filters | 65 parsers and 51 unique bitstream filters (`69` raw lines), among them H.264/HEVC/AV1/VVC/VP9/MPEG/VC-1/AAC/AC-3/DTS/MLP/ADX/XMA/AHX/CRI/DNXUC/IPU/RW2 parsers and `h264_mp4toannexb`, `hevc_mp4toannexb`, `av1_metadata`, `av1_frame_merge`, `av1_frame_split`, `vp9_superframe`, `aac_adtstoasc`, `trace_headers`, `setts`, `trim`, `dts2pts` |
| Filters | 377 LGPL (plus 30 optional GPL filters in `packages/gpl/filters`, excluded from LGPL builds): `scale`, `aresample`, `rotate`, `transpose`, geometry, blur/denoise, compositing, deinterlace/motion, 40/43 colour filters (incl. `curves`, `geq`, `haldclut`, `histogram`, `palettegen`, `paletteuse`, `pseudocolor`), audio dynamics/EQ/measure/mix/restore/spatial/visual/special (31/37), video (71/71), video measure/special (23/41), `movie`, sources, commands |
| Protocols | 32 registered (including `file` and `pipe` in the host): `http`, `https`, `tcp`, `udp`, `tls`, `rtmp`/`rtmps`/`rtmpt`/`rtmpte`, `mmsh`/`mmst`, `rtp`/`srtp`, `concat`, `concatf`, `subfile`, `crypto`, `cache`, `async`, `data`, `md5`, `fd` and related schemes |
| Programs | `ffmpeg` and `ffprobe` (incl. `-print_graphs` / `-print_graphs_file`), a module for browsers and node (`mp4.wasm` and `webm.wasm`), a player as a small module |

151 of 152 packages have code (reported by `python3 -I tools/scaffold/scaffold.py --status`). [docs/PACKAGES.md](docs/PACKAGES.md) lists all.
The whole of FFmpeg 9.1 has 2,219 components in [docs/inventory/components.tsv](docs/inventory/components.tsv); `ffmpeg -components` reports 1,482 unique LGPL components (`1,500` raw lines, including `lavfi`, which counts as a device; `FILTER_UNITS_BSF` and `TRACE_HEADERS_BSF` are each printed 10 times), plus 30 optional GPL filters in `packages/gpl/filters` (1,512 unique combined; **1,510/2,219** matched in `components.tsv`: 314/314 of tier 1, 592/628 of tier 2, 392/431 of tier 3, 212/506 of tier 4).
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

For speed, build it with `-O3`:

```sh
silk build -m ffmpeg -O3
```

With a compiler later than 13290 and Clang, that makes a program for x86-64 Linux that has all of its code three times, for processors with AVX2, with SSE4.2 and for all others, and picks one when it starts. On such a processor it took less time than FFmpeg with assembly in
47 of 47 common jobs, and the module less than FFmpeg compiled to WebAssembly in 47 of 47 ([how and how sure](docs/TESTING.md#speed-of-what-people-do-most)). `--also=none` leaves the other two out, for a smaller file and a quicker build.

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
