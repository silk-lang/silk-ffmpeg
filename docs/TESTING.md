# Testing

The reference is FFmpeg 9.1, built in plain C. Where C gives exact output, the port gives the same bytes. Where C uses floats, FFmpeg's own tolerances apply and are not widened.

## What there is

| Layer | Command | Needs | What it finds |
| --- | --- | --- | --- |
| Tests of packages | `silk test -j 2` | only Silk | mistakes in a function, against tables and checksums that C programs in `tools/reference` made |
| Samples | the same command, `tests/conformance` | only Silk | any change in decoded sound, packets or times of 38 files |
| WebAssembly | `node apps/web/test.mjs [MODULE]` | node | a wasm module that differs from the native program |
| Facades | `python3 -I tools/facades.py [NAME...]` | only Silk | an export that does not compile and that no program uses yet, which `silk build` does not report |
| Browser | `node apps/web/browser_test.mjs` | Chrome or Chromium | broken reading in a worker or with JSPI |
| FATE | `sh tools/oracle/run.sh` | FFmpeg's source, a C compiler | any difference in what is ported, by FFmpeg's own cases |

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
  The four that are skipped need the seek program.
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
- FATE has no case for FFV1 that runs yet: they need AVI and the filter `scale`. The encoder's packets are checked in `packages/codecs/ffv1/src/reference_test.silk` instead, with sums from `tools/reference/ffv1.c`.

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

Slice threads, milliseconds of real time for each picture on LLVM. Other programs used the cores as well, so 4 threads can be faster than this:

| File | 1 thread | 2 | 4 |
| --- | --- | --- | --- |
| 8 bits, 4:2:0, Rice | 29.7 | 14.8 | 9.8 |
| 10 bits, 4:2:0, range coder | 51.5 | 26.9 | 18.9 |
| small, 8 bits, Rice | 7.1 | 3.8 | 3.4 |

In the small file the two slices of a row share a column of chroma, so only the rows run side by side. C lets its threads write there at the same time.

## FATE

`make fate-list` of the reference build names 6,020 tests. `tests/fate/cases.json` has 1,755 of them as data: all commands, inputs and expected output, 75 for the first filters (tier `0f`), 1,623 for tier 1 and 57 for encoders. All 1,755 pass on the reference build through
the same runner, so a case that fails on the port is a difference of the port. `cases-av1.json` adds 18 AV1 files, since FFmpeg has no AV1 decoder in C.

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

Those that belong to one package will stand in its `src/lib.silk`. These are of the first version:

| Where | C | The port | Why |
| --- | --- | --- | --- |
| Float samples to integers that do not fit | `lrintf` gives the smallest number or 0 | the largest or smallest number | Undefined in C. The port checks the range first, so it is the same on all targets. The smallest value that differed was 65,569.3 for 16 bits, where the limit is 65,536 |
| `-c copy` of a codec that is not PCM to WAV | written | refused | The header of such a file is not ported. To `framecrc` it is copied, with other packets where C has a parser |
| Metadata of WAV: a chunk with ID3 | read | ignored | Needs `av_tags` |
| Graph with several inputs, one of which has no frame behind `-ss` | mostly an empty stream, sometimes 234, from run to run | mostly 234 | Threads: it depends on which input ends first |
| 69, too many packets that cannot be decoded | stops somewhere | may have written more before it stops | Threads |
| An output of a chained graph (`concat`) that gets no frame | says a time base of 1/1000000 | that of the filter in front | |
| More than 64 channels in a file of which no frame can be decoded | refused, 234 | an output without frames | FFmpeg sets up the conversion from the header; the port sees it with the first frame. With frames both refuse it |
| WAV output of a codec that WAV cannot hold | leaves 20 bytes or an empty file, 218 | leaves nothing, 218 | |
| Output that is the input under another name, `./a.wav` for `a.wav` | replaces it while it is read | refused | The input would be lost |
| Damaged files that another demuxer of FFmpeg takes | H.263, VVC, JPEG XL and others | `InvalidData` | Not ported |
| Options | many | an error for each that is not ported | See rule 2 in [AGENTS.md](../AGENTS.md) |

## Fuzzing

There is no fuzzer in the repository yet. Before a component is listed: change bytes of its headers, cut the files, and compare the exit code and output with C. Use the program of `silk build`
without options: it is `-O0`, and an index out of bounds ends it with exit code 134. `silk build -fbounds-checks` is ignored (COMPILER item 25). Run the same files on `silk build -O3`, which has no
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
