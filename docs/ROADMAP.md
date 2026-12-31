# Roadmap

The aim is every format that FFmpeg 9.1 has. The order: what people use most, then older formats that are still in wide use, then professional formats, then the other older ones, and **legacy formats last**.

## The size of it

From [inventory/work.json](inventory/work.json), which splits all of FFmpeg 9.1 into 286 work items with their C files, dependencies and number of FATE cases, and
[inventory/components.tsv](inventory/components.tsv), which lists its 2,219 components: 609 decoders, 273 encoders, 371 demuxers, 189 muxers, 69 parsers, 55 bitstream filters, 57 protocols and 596 filters.

| Tier | Work items | Lines of C | of them tables | Packages | |
| --- | -: | -: | -: | -: | - |
| 1 | 99 | 398,918 | 29,270 | 66 | shared parts, and what is used today |
| 2 | 73 | 301,270 | 34,999 | 47 | professional and broadcast, most filters, network |
| 3 | 41 | 211,581 | 47,519 | 32 | older but still found |
| 4 | 19 | 115,992 | 37,884 | 5, to be split | legacy: games, dead codecs, rare formats |
| X | 18 | 76,989 | 2,086 | none yet | bindings to other libraries |
| H | 35 | 139,293 | 8,959 | none yet | hardware |

One more item, `compat/`, is not ported. Lines are without comments and blank lines. They say what is large, not how long it takes.

**1,510 of the 2,219 components are here** (alias-normalized against [inventory/components.tsv](inventory/components.tsv), including 30 optional GPL filters in `packages/gpl/filters` excluded from LGPL builds): **314 of 314** of tier 1, **592 of 628** of tier 2, **392 of 431** of tier 3, and **212 of 506** of tier 4 (`0/215` hardware, `0/125` external libraries). `apps/ffmpeg -components` reports 1,482 unique LGPL entries (`1,500` raw lines, including `lavfi`, which counts as an input device; `FILTER_UNITS_BSF` and `TRACE_HEADERS_BSF` are each printed 10 times; 1,512 unique combined with the 30 GPL filters). `python3 -I tools/scaffold/scaffold.py --status` reports **151 of 152** packages with code.

**These work items have all their components**, but for those of tier 4, with the differences that the `lib.silk` of each package lists: `h264-dec`, `h264-parse`, `hevc-dec`, `hevc-parse`, `vp9-dec`, `vp8-webp`, `cbs-core`, `cbs-h264`, `aac-dec-core`,
`aac-enc`, `mpegaudio`, `opus`, `vorbis`, `flac-alac-tta`, `pcm`, `mjpeg`, `mjpeg-enc`, `png-gif`, `pnm-dpx-bmp-raw`, `current-codecs`, `ffv1`, `text-subtitles`, `bitmap-subtitles`, `subtitle-formats`, `matroska-demux`, `matroska-mux`, `mov-demux-1` and `-2`,
`mov-mux-1` and `-2`, `mpegts`, `ogg`, `iamf`, `format-tags`, `bsf-annexb-extradata`, `filter-essential-video-1` to `-3`, `filter-essential-audio-1` and `-2`, and the scaler and the resampler.
Parts of these are done: `bsf-other`, `raw-image-formats` (no AV1), `format-mux-core`, `format-io-core`, `audio-es-formats`, `current-formats`, `dv-video`, `wav-aiff-caf` (only WAV), and the command line.

**Legacy is last also inside of a work item.** An item follows the C files, and some files have old and new components side by side: 183 of the 506 components of tier 4 are in 38 items of
earlier tiers, such as 69 ADPCM decoders for games, VP7 beside VP8, and AMV beside JPEG. The column `tier` of `components.tsv` decides, not the tier of the item: these 183 are ported in milestone 7.
[PACKAGES.md](PACKAGES.md) counts them for each package. The same holds for components of tier 2 and 3 in earlier items, unless they come for free.

**Not in these numbers:** the 20 demuxers and 10 muxers of libavdevice for cameras, screens and sound cards. They are in the items `dev-*`; `lavfi`, which FATE needs, is in tier 1.

## Milestones

Each ends with something that runs, native and in wasm, and with the FATE cases for it switched on.

### 0. A vertical slice (this repository)

WAV read, written and sought, 33 PCM decoders and 29 encoders, `framecrc`, `crc`, `md5` and `framemd5`, the command line, the wasm module, all packages as stubs, the reference tools.

### 1. Foundation

- Bit readers and VLC tables, transforms, DSP tables, hashes, parsers and bitstream filters, shared parts of demuxers and muxers, tags, options, frame metadata.
- One component of each other kind through the interfaces: Matroska with FFV1, FLAC, a filter graph with a few filters, a bitstream filter. **Then the interfaces are frozen.**
- `ffprobe` for what exists, and the seek program that FATE uses.
- Compiler: 25, 1, 3, 10, 11, 14, 20, 21, 23.

Done when FFV1 in Matroska is equal to FFmpeg on native and wasm, and a new package merges without touching another file.

**State:** the first half is reached, see [TESTING.md](TESTING.md#results-of-milestone-1). The second holds for components: the packages of Matroska, FFV1, FLAC and the filters came from three branches, and none of their files was in conflict.
The branches did change the same shared drivers and documents. The interfaces are frozen, `StepDecoder` with them since H.264 uses it: see [section 5 of ARCHITECTURE.md](ARCHITECTURE.md#what-is-frozen).
Of the compiler items above, 14, 20, 21 and 23 are open; see [COMPILER.md](COMPILER.md).

### 2. Files of today in a browser and on a server

- MP4, the muxer for Matroska and WebM, H.264, AAC, PNG and JPEG. The first speed measurements of a whole decoder.
- npm package with a small module for MP4, and WebCodecs where the browser has it.
- Compiler: 2, 4, 5, 12, 15 to 19, 22.

Done when a page plays an MP4, and the H.264, AAC and MP4 cases pass.

**State:** reached. MP4, MOV, Matroska and WebM are read and written, and H.264, AAC, PNG, JPEG and GIF are decoded, all but H.264 encoded; scaling, resampling and the bitstream filters of H.264
came early from milestone 3. A page played MP4 files with H.264 and AAC from a module of 1.6 MB and got the same pictures and sound as FFmpeg gives. Of the FATE cases whose components are here, 973 of 977 pass; the 4 others need
groups of streams on the command line (IAMF) or the parser of HEVC. [TESTING.md](TESTING.md#results-of-milestone-2) has the results. The npm package in `apps/npm` and the page in `apps/play`
play MP4 with WebCodecs or with a module of 1.4 MB. The package is not published. Not done: IAMF in the muxer of MP4.

### 3. The rest of tier 1

HEVC, VP8, VP9, VVC, Opus, Vorbis, MP3, MPEG-TS, Ogg, WebP, GIF, subtitles, scaling, essential filters, HTTP. **AV1** runs beside it as its own track. After milestone 1, packages of milestones 2 and 3 can be ported side by side.

Done when the 1,623 cases of tier 1, the 57 encoder cases and the 18 AV1 cases in `tests/fate` pass. The first full release.

**State:** reached on `integrate/milestone-3` (`261c542`). HEVC, VP8, VP9, AV1 (single-threaded from `dav1d` 1.5.3, BSD-2-Clause), VVC (single-layer), Opus, Vorbis, MP3, MPEG-TS, Ogg, WebP, GIF, subtitles, scaling, essential filters, HTTP/HTTPS/TCP/UDP/TLS and local protocols, raw PCM demuxers, `framehash`/`hash`/`streamhash`/`uncodedframecrc`, `-print_graphs`/`-print_graphs_file`, and the small `webm.wasm` module (`856,379` bytes, `332,437` gzip) for `apps/npm` are integrated.
All **2,000 of 2,000** runnable cases in `tests/fate/cases.json` pass on both native (`-O3 -fbounds-checks`) and wasm (`apps/web/out/av.wasm`), and all **18 of 18** cases in `tests/fate/cases-av1.json` pass on both native and wasm.
[TESTING.md](TESTING.md#results-of-milestone-3) has the results. Not in this milestone:

- Multilayer VVC (`nuh_layer_id > 0`) returns `PATCHWELCOME`; AV1 `OptionDesc` knobs (`alllayers`, `oppoint`, `filmgrain`) are not exposed yet (defaults match `libdav1d.c:594`).
- The 11 remaining cases of 2,011 in `cases.json` need components outside Milestone 3 (`AVDEVICE` 3, `IFF_DEMUXER` 3, `VOBSUB_DEMUXER` 3, `FIFO_MUXER` 1, `DCA_DECODER` 1).

### 4. Speed

Vector kernels for what profiles show, frame threads, threads in wasm. Compiler: 6, 7, 8, 9, 13.

Done when the decoders of tier 1 are measured against FFmpeg with assembly and the numbers are published.

The [measurements](TESTING.md#speed-of-what-people-do-most) and vector kernels for 128 bits are there. Wider vectors and threads in wasm are not.

### 5. Older formats still in wide use, then tier 2

First MPEG-1, MPEG-2, MPEG-4 Part 2, H.263, AVI and FLV: archives and broadcasters still use them, so they come before the professional formats. They are the items `mpegvideo-common`, `mpeg12-video`,
`mpeg4-video`, `h263-h261`, `avi` and `flv-swf` (23,636 lines). They keep tier 3 in the inventory. Of tier 2 they also need `mpegvideo-me-rc`, `mpegvideo-enc` and `mpegps-vob-dv`, so those come first.

Then ProRes, DNxHD, AC-3, DTS, TrueHD, JPEG 2000, EXR, TIFF, MXF, HLS and DASH, RTMP and RTP, the remaining filters, those under the GPL in `packages/gpl`, the full command line.

**State:** reached (tier 2 is `592/628` in `components.tsv`, with **all 314/314** of tier 1). MPEG-1/2/4, H.263/H.261, AVI, FLV/SWF, ProRes, DNxHD, DV, AC-3/E-AC-3, DTS/DTS-HD, MLP/TrueHD, JPEG 2000, EXR, TIFF, MXF, HLS/DASH/Smooth/Segment/FIFO, RTMP/MMS/RTP, 40/43 colour filters, audio/video filter suites, and 30 GPL filters in `packages/gpl/filters` (kept out of LGPL builds per Rule 7) are integrated. Deferred tier-2 items include `colorspace`/`lut1d`/`lut3d` (`av_filters_colour`), `uspp` (needs `av_snow` in `packages/gpl/filters/silk.toml`), `vobsub`, `rtsp`/`dash` demux, and `evc`/`lcevc`. See [TESTING.md](TESTING.md#results-of-milestones-5-6-and-7).

### 6. The rest of tier 3

WMV and VC-1, WMA, RealVideo, Theora, ADPCM, speech codecs, ASF.

**State:** reached (`392/431` in `components.tsv`; **all Tier 1–3 packages** have code). WMV1/2/3 & VC-1, WMA1/2, RealVideo (RV10–RV60), Theora/VP3/VP5/VP6, Indeo 3/4/5, SVQ1, MSS1/MSS2, Snow, Dirac/VC-2, HuffYUV, ATRAC, QDM2/QDMC/RALF, RealAudio, Speex/EVRC/QCELP/AMR/G.722/G.726/G.729, APE demux, ASF, older formats (57/57 incl. tier 4), older audio, older video (45/54), audio_special (31/37 incl. tier 4), and video_special (23/41) are integrated. Cleanly deferred tier-3 items are documented in each package's `lib.silk` (e.g. `svq3`, `aic`/`g2m`/`imm4`/several encoders in `older_video`, remaining 18 tier-3 filters in `video_special`, `adecorrelate`/`afftfilt`/`apsyclip`/`hdcd`/`showcwt`/`spectrumsynth` in `audio_special`). See [TESTING.md](TESTING.md#results-of-milestones-5-6-and-7).

### 7. Tier 4, legacy, last

Game formats, Smush, TwinVQ, old screen and lossless codecs, rare containers: 19 work items with 323 components, and the 183 that were left out of earlier items.

**State:** in progress (`212/506` of tier 4 in `components.tsv`; **151 of 152** packages now have code). Integrated so far: all 69/69 game ADPCM/DPCM codecs (`av_adpcm`, 86+ total), all 10/10 raw image pipes (`av_raw_image_formats`), all 4/4 bintext demuxers (`av_older_formats` 57/57), all 5/5 tier-4 MJPEG decoders (`av_mjpeg` 10/10), all 6/6 tier-4 subtitle decoders (`av_text_subtitles` 25/25), all 4/4 tier-4 `dxv_notchlc_vbn` codecs (`7/7`), all 4/4 tier-4 `av_filters_video` sources (`71/71`), both `xma1`/`xma2` decoders (`av_wma` 6/9), both `kux`/`avm2` (`av_flv_swf` 7/7), `smush_codecs` (`sanm`), `twinvq_metasound` (`twinvq`/`metasound`), `legacy_audio` (25/29, remaining 4 deferred incl. `ftr` needing `av_aac`), `legacy_video` (33/134, incl. all 5/5 parsers), `legacy_formats` Batch 1 (24/157: 21 demuxers + 3 muxers), `fits` d+e (`av_older_video`), 8/14 tier-4 `audio_special` filters, and 5/8 tier-4 GPL filters (`30/34` total in `packages/gpl/filters`). In flight on branches: `aiff-caf-tier4` (`pcm_vidc`/`wavarc` verified), `vp3-vp4` (`vp4`), `packed-canopus-tier4` (`avrp`), `vp8-vp7` (`vp7`), and `filters-video-special-part3`.

### Beside the others

Bindings to encoder libraries from milestone 3 on, hardware after milestone 6, ports of encoders that FFmpeg only links after milestone 5.

## Things to know when planning

- Some items of tier 1 need functions from lower tiers, such as parts of `mpegvideo-common`. Take only those functions, into `core`. Nine packages
  name one of a later tier: `av_bsf` (`av_mlp_truehd`), `av_mjpeg_enc` (`av_mpegvideo`), `av_mux_headers` (`av_cbs_other`), `av_mp4_mux` (`av_iamf`), `av_mpegts` (`av_mpegps_vob_dv`), `av_rtp`
  (`av_realmedia_wtv`), `av_packed_canopus_speedhq` (`av_mpeg12_video`), and `av_dash_smooth_mux` and `av_net_rtmp_mms` (`av_flv_swf`).
- Four items of tier 1 have no package: the three registries, which the list of a program replaces, and `util-hwcontext-core`, which comes with hardware.
- The foundation limits how many people can work at once. In a simulation on lines of code, workers beyond about 6 had nothing to do while each waited for all dependencies; with frozen signatures and recorded packets 16 to 32 could.
- 149,672 lines of tiers 1 to 4 are tables, which a script converts.
