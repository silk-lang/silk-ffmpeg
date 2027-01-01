# Porting FFmpeg C to Silk

The rules for porting a component of FFmpeg 9.1. "Item N" means an entry in [COMPILER.md](COMPILER.md), a gap of the compiler or the library. A form that this guide calls "for now"
exists because of such a gap. Mark the place with `TODO(silk N)`, or with the name of the reproducer while it has no number, so that it goes away when the gap does, and do not bend a design around one. A new gap gets an item and a reproducer.

The examples in sections 3 to 11 were compiled and run on Direct (`-O0`, `-O3`) and LLVM (`-O3`) with compiler 12363-952ecb15c3dd before this repository was made. They show forms and are not files of
this repository, unless a path is given. The port itself needs release 13080.

## Contents

1. [Steps for one component](#1-steps-for-one-component)
2. [Modules, names and formatting](#2-modules-names-and-formatting)
3. [Integers](#3-integers)
4. [Structs, enums, unions, bit fields](#4-structs-enums-unions-bit-fields)
5. [Tables](#5-tables)
6. [Codecs, demuxers and filters](#6-codecs-demuxers-and-filters)
7. [Templates and macros](#7-templates-and-macros)
8. [Planes, slices and raw pointers](#8-planes-slices-and-raw-pointers)
9. [Buffers, frames and references](#9-buffers-frames-and-references)
10. [Errors](#10-errors)
11. [Allocation and cleanup](#11-allocation-and-cleanup)
12. [Threads](#12-threads)
13. [Tests](#13-tests)
14. [WebAssembly](#14-webassembly)
15. [Comparing with C](#15-comparing-with-c)
16. [Vectors](#16-vectors)

## 1. Steps for one component

1. Pick a package without code (see [AGENTS.md](../AGENTS.md)) and read its entry in `inventory/work.json`: the C files, their size, what it depends on and the test cases.
   `inventory/components.tsv` says which components of these files are legacy and stay out.
   Your change stays inside that package. If something shared is missing, that is a change of its own, first.
2. Copy the copyright notice of each C file unchanged (`tools/notice.py` prints it) and add one line that says what was ported:
   `// Port of libavcodec/golomb.h and golomb.c (FFmpeg 9.1).` A file under the GPL goes to a package below `packages/gpl`, never into another.
3. List what the file takes from macros and `config.h`. A `HAVE_*` or `ARCH_*` switch becomes `static if` on `Target`, or goes away. A `CONFIG_*_DECODER`
   switch goes away: the program lists its components (section 6).
4. Copy tables with a script and keep the script in `tools/tables`, in a file for this package, never by hand.
5. Port bottom up, one C function to one Silk function while the behavior is unproven. Restructure after the comparison passes.
6. Compare with the unmodified C file: link both into one program, feed both random and damaged input, and compare the results **and the state after each
   call** (section 15). Then run the cases of FATE for the component ([TESTING.md](TESTING.md)).
7. Measure with `callgrind`. Its counts do not change with the load of the machine, unlike times.
8. Add the component to `components()` when all its cases pass, and not before. No list has to change.

## 2. Modules, names and formatting

- One package for each part that someone may want alone. A package has one facade, `src/lib.silk`, which holds `pub import` lines and `components()`.
  Packages name each other by path in `silk.toml`:

```toml
[package]
name = "av_pcm"

[dependencies]
av_core = { path = "../../core/base" }
```

  `silk build` and `silk test` read this file. A bare `silk -o x main.silk` does not and reports `V0002`.

- Names: `av_crc_get_table` becomes `crcTable`. Drop `av_`, `ff_` and the module prefix. Functions and fields are `camelCase`, types `PascalCase`, constants `UPPER_CASE`, files `snake_case.silk`.
- What makes a value is `new`, or `from`, `over` and the like when there are several ways. A flag is `isX`, `hasX` or a verb, `cropsExactly`. A number that C returns as an error is a `Result`, and "none" is an `Option`. A constant of a group
  starts with the group, `TX_IN_PLACE`, `DECODER_DELAY`. A name in a facade has to make sense alone: `TransformKind` and not `Kind`.
- Look into `av_core`, `av_bits` and `av_dsp` before you write a helper. [ARCHITECTURE.md](ARCHITECTURE.md#10-signatures-of-the-shared-packages) lists what they have.
- A `///` comment says what a function promises and names the C function in backquotes, so that a search for `get_se_golomb` finds the port.
- Everything is private unless marked `pub`. A field that callers must not touch starts with `_`. A generic `pub fn` cannot use a private helper (`V0029`), so that helper is `pub` with a leading `_`.
- `silk fmt` decides the layout, and `silk fmt --check` must pass. There are no semicolons between statements. A `return` value starts on the same line. The preprocessor does not exist.

**Things that surprise people who come from C**

- An array has no `len`: write `ARRAY[..].len`.
- A static function of a type needs `Self.` in front. `default` and names of types cannot be names of methods.
- There are no nested functions with slices in their parameters, since they need lifetimes (`V0028`).
- Literals take the type of the other side only when it is known: `expectEqual(n, 3usize)`, `unwrapOr(-1i64)`. Large unsigned literals need `u64`.
- `if let` and `while let` always need braces. A nested pattern such as `.Err(.EndOfFile)` does not exist: use `isEndOfFile(e)`.
- An exported function is `unsafe export fn`, and a call to an unsafe function needs an `unsafe` block even inside one.

## 3. Integers

| C | Silk |
| --- | --- |
| `int`, `unsigned`, `int64_t`, `uint8_t` | `i32`, `u32`, `i64`, `u8` |
| `size_t`, `ptrdiff_t` (`linesize` in hot code) | `usize`, `isize` |
| `long` | `i64` or `i32`, whichever the format means |
| `x + 1U`, `(unsigned)x * y`, `SUINT` | plain `x + 1`, `x * y` |
| `av_log2(x)`, `av_clip`, `av_clip_uint8`, `av_clip_int16`, `av_clip_intp2`, `av_clip_uintp2`, `sign_extend`, `FFABS`, `mid_pred` | `log2`, `clip`, `clipU8`, `clipI16`, `clipSigned`, `clipUnsigned`, `signExtend`, `magnitude`, `median3` of `av_core` |
| `av_bswap32`, `AV_RL32`, `AV_WB16` | `bswap32` (`std.num`), `readU32Le`, `writeU16Be` (`std.encoding.endian`) |
| `(int)f`, `lrintf(f)` | see "Floats" |

**Overflow.** Signed and unsigned arithmetic wrap at every optimization level on both backends. No optimization assumes that signed overflow cannot happen, so `a + 1 > a` is false for the largest `a`. The casts that FFmpeg needs against undefined behavior go away.

```silk
// C: `unsigned` or `SUINT` casts keep signed overflow defined. In Silk `+`, `-`, `*` and unary `-` wrap for every
// integer type, at every optimization level, so the casts go.
[[gnu::noinline]]
fn butterfly(a: i32, b: i32) -> i32 { return a + b }

[[gnu::noinline]]
fn mull(a: i32, b: i32, shift: u32) -> i32 { return @cast<i32>((@cast<i64>(a) * b) >> shift) }
```

`i32 * i32` stays an `i32` even when the result is assigned to an `i64`. Widen one side first, as in C.

**Conversions.** The rules are those of C, without a warning when a value gets cut:

```silk
// Small integers promote to `i32` as in C, and storing the result in a smaller type drops the high bits without a word.
[[gnu::noinline]]
fn promoted(a: u8, b: u8) -> i32 { return a - b }

[[gnu::noinline]]
fn stored(a: i32) -> i16 { return a }

// Sign extension: `sign_extend` of libavcodec/mathops.h. This one, for a `u32`, and the next two are in `av_core`: import them.
[[gnu::always_inline]]
pub fn signExtend(value: i32, bits: u32) -> i32 { return value << (32 - bits) >> (32 - bits) }

// `av_clip_uint8` and `av_clip_intp2`.
[[gnu::always_inline]]
pub fn clipU8(a: i32) -> u8 { return @cast<u8>((a & ~0xFF) != 0 ? ~a >> 31 : a) }

[[gnu::always_inline]]
pub fn clipSigned(a: i32, bits: u32) -> i32 {
  const half = 1 << bits
  return ((a + half) & ~(2 * half - 1)) != 0 ? (a >> 31) ^ (half - 1) : a
}
```

```silk
// The same trap as in C: `len` is unsigned, so the negative `at` turns into a large number.
[[gnu::noinline]]
fn before(at: i32, len: u32) -> bool { return at < len }

[[gnu::noinline]]
fn beforeFixed(at: i32, len: u32) -> bool { return at < 0 || @cast<u32>(at) < len }
```

**Large literals.** A literal without a suffix gets its type from its size, before the sign: `const LEAST: i64 = -0x80000000` is `0x80000000`, since `0x80000000` is a `u32` and `-` wraps. Write `-0x80000000i64`.

**Shifts.** The count is taken modulo the width of the promoted left side: `x << 32` is `x` for 32 bits and `x << 33` is `x << 1`. That is what x86 does and is the same on all backends, but C code that avoids a count of 32 still has a reason. Keep `get_bitsz(0)`-style checks. Shifting a negative number left is defined, `>>` of a signed number copies the sign. `1 << 40` is an `i32` and is refused with `C0119`; write `1i64 << 40`.

**Division** truncates like C. A zero divisor and `INT_MIN / -1` end the program, so check divisors that come from a file.

**Floats.** Multiply and add are never fused on their own; ask for it with `std.math.fma`. A float that does not fit becomes the nearest integer that does, and NaN becomes 0, on every target. C on x86-64 gives the smallest integer for all of them, so where a file can bring such a number, write what C does: `nearest` of `av_core`, `truncate32` of `av_dsp`. For `rint` there is `math.roundEven`, which is one instruction in WebAssembly.

## 4. Structs, enums, unions, bit fields

A struct is `Copy` when all its fields are. One that owns something is an `owned struct`, and then an assignment moves it. `var s: S = {}` gives zeros, if zeros are a value of every field.

```silk
// C: typedef struct SliceContext { int mb_x, mb_y; DECLARE_ALIGNED(16, int16_t, mb)[16 * 48]; ... }
// A field takes no attributes, so what needs an alignment gets a type of its own.
pub struct [[gnu::aligned(32)]]Coefficients {
  pub v: [768]i16,
}

[[zeroable]]
pub struct SliceContext {
  pub mbX: i32,
  pub mbY: i32,
  pub qscale: u8,
  pub mb: Coefficients,
}
```

The attribute stands behind `struct` or in front of it. `struct [[gnu::packed]]` works too, but see "Headers".

**Enums.** Use one where C uses an enum, and constants for flags. A number from a file never becomes an enum by a cast:

```silk
// Numbers that a file or the API shows stay as they are in C.
pub enum PictureType : u8 {
  None = 0,
  I = 1,
  P = 2,
  B = 3,
}

// A number becomes a variant only through a check.
fn pictureType(code: u32) -> Option<PictureType> { return Type.enumFrom<PictureType>(code + 1) }

// `AV_CODEC_FLAG_*`: bits are plain constants, not an enum.
pub const FLAG_UNALIGNED: u32 = 1 << 0
pub const FLAG_LOW_DELAY: u32 = 1 << 19
```

**Unions.** For reading the bits of a number there is `@bitcast`. A union with a tag next to it is an enum with fields. A bare `union` exists, but each read needs `unsafe`; it is only right for the C API.

```silk
// C: union { float f; int i; }. For the bits of a number use `@bitcast`.
fn floatBits(x: f32) -> u32 { return @bitcast<u32>(x) }

// C: a union with a separate field that says which member counts. That is a tagged enum.
pub enum SideData {
  Palette([256]u32),
  SkipSamples { start: u32, end: u32 },
  NewExtradata(u32),
}

fn skipped(d: &SideData) -> u32 {
  return match d {
    .SkipSamples { start, end } => *start + *end,
    _ => 0,
  }
}
```

**Bit fields.** `id: u32 : 21` does not parse (item 16). In a structure that no format prescribes, use plain fields: a `bool` or `u8` costs little. Where the size counts, keep the word:

```silk
// C: unsigned codec_id:16, flags:5, is_key:1. Keep the word and name its parts.
pub struct PackedEntry { word: u32 }

impl PackedEntry {
  pub fn new(codecId: u16, flags: u32, isKey: bool) -> Self {
    return { codecId | ((flags & 31) << 16) | (@cast<u32>(isKey) << 21) }
  }
  pub fn codecId(self: Self) -> u16 { return @cast<u16>(self.word) }
  pub fn flags(self: Self) -> u32 { return (self.word >> 16) & 31 }
  pub fn isKey(self: Self) -> bool { return (self.word >> 21 & 1) != 0 }
}
```

**Headers.** A file is not a struct. Read each field at its offset, after one check of the whole length:

```silk
// A header of a file is read field by field, never by a cast of its bytes to a struct.
pub struct BitmapInfo { pub width: i32, pub height: i32, pub depth: u16, pub fourcc: u32 }

pub fn parseBitmapInfo(b: &[u8]) -> Option<BitmapInfo> {
  if (b.len < 40) return .None
  return .Some({
    .width = @cast<i32>(readU32Le(b, 4)), .height = @cast<i32>(readU32Le(b, 8)), .depth = readU16Le(b, 14), .fourcc = readU32Be(b, 16),
  })
}
```

## 5. Tables

A table is a `const` at file scope. It is stored once and read without `unsafe`. Pass a big one as `&[N]T`, or `&[T]` where the length varies.

**Tables that C computes** at startup or with a host program (`*_tablegen.c`) come from a `const fn`. The compiler runs it, so there is no initialization, no lock, and it works in WebAssembly:

```silk
// C fills this in ff_dct_init or with a host program. Here the compiler runs `buildZigzag`, and only the result is in
// the program.
const fn buildZigzag() -> [64]u8 {
  var out: [64]u8 = {}
  var x = 0
  var y = 0
  for (var i = 0; i < 64; i++) {
    out[i] = @cast<u8>(y * 8 + x)
    const up = ((x + y) & 1) == 0
    if (up && x == 7) y++
    else if (up && y == 0) x++
    else if (!up && y == 7) x++
    else if (!up && x == 0) y++
    else {
      x += up ? 1 : -1
      y += up ? -1 : 1
    }
  }
  return out
}

pub const ZIGZAG: [64]u8 = buildZigzag()
static assert(ZIGZAG[63] == 63 && ZIGZAG[2] == 8, "zigzag")
```

```silk
// `VLCElem` and a one-level `init_vlc`, for a code whose lengths and values the standard lists.
pub struct VlcEntry { pub symbol: i16, pub bits: i8 }

const LENGTHS: [5]u8 = { 1, 2, 3, 4, 4 }
const CODES: [5]u8 = { 1, 1, 1, 1, 0 }

const fn buildVlc(lengths: &[u8], codes: &[u8]) -> [16]VlcEntry {
  var table: [16]VlcEntry = {}
  for (var s = 0; s < 5; s++) {
    const spare = 4 - lengths[s]
    for (var i = 0; i < 1 << spare; i++) table[(codes[s] << spare) + i] = { @cast<i16>(s), @cast<i8>(lengths[s]) }
  }
  return table
}

const VLC: [16]VlcEntry = buildVlc(LENGTHS[..], CODES[..])
```

`static assert` checks a value of the table at compile time. One evaluation can take 2,000,000 steps and calls can nest 128 deep. A table with 65,536 simple entries fits. Integer and float arithmetic work, but `sin`, `exp` and `pow` do not (item 17). Until they do, decide by what the decoder promises: an integer decoder gets its table copied from C by a script, and any other can build it at first use.

**Tables at first use.** This is `ff_thread_once`. It is the form of last resort, since it needs `unsafe` and is state that outlives a call.

```silk
// `ff_thread_once`: a table that needs `sin`, which the compiler cannot evaluate. `sineWindow` is the only way to it.
static window: [1024]f32 = {}
static isReady: AtomicBool = {}
static filling: RawMutex = {}

pub fn sineWindow() -> &'static [f32] {
  if (!isReady.load(Ordering.Acquire)) {
    filling.lock()
    // SAFETY: nobody reads `window` before `isReady`, and the lock lets one thread in, which unlocks it.
    unsafe {
      if (!isReady.load(Ordering.Relaxed)) {
        for (var i: usize = 0; i < 1024; i++) window[i] = @cast<f32>(math.sin((@cast<f64>(i) + 0.5) * math.PI / 2048.0))
        isReady.store(true, Ordering.Release)
      }
      filling.unlock()
    }
  }
  return unsafe { &window }
}
```

## 6. Codecs, demuxers and filters

FFmpeg has one struct with the name, the capabilities, a dozen function pointers and `priv_data_size`. In Silk this is three things: constant data to find the
component, one function that opens it, and one interface to use it. They are all in `packages/core/base/src/plug.silk`.

| FFmpeg | here |
| --- | --- |
| `FFCodec`, `FFInputFormat`, `FFOutputFormat` | `DecoderDesc`, `EncoderDesc`, `DemuxerDesc`, `MuxerDesc` |
| `priv_data` and `init` | your own struct, made by `open` |
| `close` | nothing: the struct owns what it uses |
| `AVOption` table, `priv_class` | `const OPTIONS: [N]OptionDesc`, and in `open` `setDefaults` and `setGiven` on your struct. A field is found by the name of the option, or by `.field`. A default that is a text is `.Text({ "320x240" })`. In a `const fn` that makes rows, `optionName`, `optionHelp` and `optionText` turn a slice into what a row has: no address, so that a program starts faster |
| `cb.decode`, `AV_CODEC_CAP_DELAY` | `decode` gives frames to a sink and returns the bytes it used, `drain` gives the rest. `DECODER_*` bits say what the driver has to know |
| `ff_get_buffer`, `ff_progress_frame_get_buffer` | `FramePool.get`, and `Picture.start` for one that others wait for |
| `ff_thread_finish_setup` | the end of `StepDecoder.begin`; see section 12 |
| `avctx->execute2` | `forEach(env.jobs, n, &job)`, or `forEachOf(env.jobs, n, &state, run<P>)` for a function that is generic |
| `ff_init_block_index`, `s->dest[0]`, `linesize` | `PictureWriter.shared` or `Bands`, and `flat()` of a block; see section 8 |
| `ff_format_shift_data` | `Writer.makeRoom` |
| `s->pb` | the `Reader` or `Writer` that comes with each call. It belongs to the driver |
| `st->`, `s->metadata`, `avpriv_new_chapter` | `file: &mut Container`, which also comes with each call |
| `avctx->width = x`, `st->codecpar` | `params` of the component. Whoever finds something out writes it there |
| `need_parsing`, `ffstream(st)->...` | `Stream.parsing`, `Stream.skip`, `Stream.probe`. The driver does the rest |
| `ff_combine_frame`, `ParseContext` | `av_codec.Joiner` |
| `ff_framesync_*` | `av_graph.FrameSync` |
| `extern const FFCodec ff_x_decoder` and `allcodecs.c` | `components()` of the package |

A decoder, shortened from `packages/codecs/pcm/src/pcm.silk`:

```silk
impl Decoder for PcmDecoder {
  fn params(self: &mut Self) -> &mut CodecParams { return &mut self.params }
  fn decode(self: &mut Self, env: &Env, packet: &Packet, data: Padded, out: &mut dyn FrameSink) -> Result<usize, Error> {
    ...
    var frame = try AudioFrame.new(env.alloc, self.format, self.layout, self.sampleRate, samples)
    ...
    try out.frame(.Audio(frame))
    return .Ok(data.len())
  }
  fn drain(self: &mut Self, env: &Env, out: &mut dyn FrameSink) -> Result<void, Error> { return .Ok() }
  fn flush(self: &mut Self) {}
}

fn open(o: &mut DecoderOpening) -> Result<AnyDecoder, Error> {
  if (o.params.layout.channels == 0) return .Err(.InvalidArgument)
  return AnyDecoder.new<PcmDecoder>(o.alloc, { ... })
}
```

- `AnyDecoder` owns a state of any type, since the library has no owner for a `dyn` value yet (item 14). A list in a descriptor is a slice of a
  constant array, `FORMATS[..]`. Lists hold copies of descriptors: they are from when the address of a single constant was no constant.
- `probe` is a function of the descriptor because it runs before anything is open.
- A component has no global state, prints nothing, starts no thread and opens no file. What it needs is in `Env` and `Input`.
- `open` checks everything that later calls rely on. Later calls check what comes from the data.
- `packages/formats/wav` is the model for a demuxer and a muxer, `packages/codecs/pcm` for codecs. `tests/conformance/src/toy.silk` has the shortest form of the others: a video encoder with a delay, a
  `StepDecoder`, a parser, a bitstream filter, a container with chapters, a cover and an index. `packages/core/graph/src/graph_test.silk` has filters with one and with two inputs.

Rules that C has in other places:

- **A demuxer that is at the end** returns `.Ok(.None)`. `EndOfFile`, which `io.packet` gives when nothing is left, means the same. Any other error ends the file and is reported.
- **Position of a packet.** An index entry without a known place has position -1, and is there for its time only. The driver cannot go there.
- **Properties of frames.** The driver fills a frame of a decoder without `DECODER_DELAY` from the packet: times, duration, side data. With a delay the picture that comes out does not belong to the packet that went in, so such a decoder calls
  `setPictureProperties` itself, where C calls `ff_get_buffer`.
- **`params` is shared.** The demux driver writes what a parser found into the decoder, as if both had one `AVCodecContext`. So a decoder that uses `videoDelay` reads it from there each time.
- **A `check` of a muxer** has to look at the packet and not only at the codec, since a copied stream may have gone through the filter already.
- **`finish` of a `FrameFilter`** is called at each request after the end of the inputs, until it gives nothing. Then the output has ended.
- **A filter with several inputs** takes `FrameSync` into its struct and `SYNC_OPTIONS` into its table when C uses `FRAMESYNC_DEFINE_CLASS`.

## 7. Templates and macros

`*_template.c`, `BIT_DEPTH`, `pixel`, `FUNC()` and `RENAME()` become generic functions. The bit depth is an empty type, since a number cannot be a parameter (item 18):

```silk
// FFmpeg compiles hevcdsp_template.c once for each BIT_DEPTH, with `pixel`, `av_clip_pixel` and FUNC() made by
// bit_depth_template.c. Here the depth is an empty type, and a function that depends on it is generic.
pub struct Depth8 {}
pub struct Depth10 {}
pub struct Depth12 {}

pub const fn bitDepth<D>() -> i32 {
  static if (Type.same<D, Depth8>()) { return 8 }
  else static if (Type.same<D, Depth10>()) { return 10 }
  else static if (Type.same<D, Depth12>()) { return 12 }
  else { @compileError("not a bit depth") }
}

/// `av_clip_pixel`.
[[gnu::always_inline]]
pub fn clipPixel<P, D>(v: i32) -> P {
  const top = (1 << bitDepth<D>()) - 1
  return @cast<P>(v < 0 ? 0 : v > top ? top : v)
}
```

```silk
/// `FUNC(add_residual)`. `P` is `pixel`, `D` is BIT_DEPTH.
fn addResidual<P, D>(dst: &mut PlaneMut<P>, residual: &[i16]) {
  for (var y: usize = 0; y < dst.height(); y++) {
    const line = dst.row(y)
    const add = residual[y * line.len..][..line.len]
    for (var x: usize = 0; x < line.len; x++) line[x] = clipPixel<P, D>(line[x] + add[x])
  }
}

/// `FUNC(dequant)`: `static if` where the C code has `#if BIT_DEPTH <= 9`.
fn scaleDc<D>(dc: i16) -> i32 {
  const shift = 14 - bitDepth<D>()
  static if (bitDepth<D>() < 14) { return (((dc + 1) >> 1) + (1 << (shift - 1))) >> shift }
  else { return (dc + 1) >> 1 }
}
```

`static if` removes the other branch before it is checked, so each branch may only make sense for its own types. An unknown depth is an error at compile time.

The DSP table is where the depth of the stream meets the types. It is written once:

```silk
/// `HEVCDSPContext` for one pixel type.
pub struct ResidualDsp<P> {
  pub addResidual: *fn(&mut PlaneMut<P>, &[i16]),
  pub scaleDc: *fn(i16) -> i32,
}

fn dspOf<P, D>() -> ResidualDsp<P> { return { .addResidual = addResidual<P, D>, .scaleDc = scaleDc<D> } }

/// `ff_hevc_dsp_init`. Each supported depth is named once, here.
pub fn highDsp(bits: u32) -> Option<ResidualDsp<u16>> {
  return match bits {
    10 => .Some(dspOf<u16, Depth10>()),
    12 => .Some(dspOf<u16, Depth12>()),
    _ => .None,
  }
}
```

As a `const fn`, `dspOf` makes a table at compile time.

**Macros that take an operation**, like `OP` in h264qpel, get a type with a method:

```silk
// h264qpel_template.c builds put_ and avg_ from one body with `#define OP(a, b)`. The operation is a type with a method.
interface Store { fn store(self: &Self, old: i32, new: i32) -> i32 }
struct Put {}
struct Avg {}

impl Store for Put {
  [[gnu::always_inline]]
  fn store(self: &Self, old: i32, new: i32) -> i32 { return new }
}

impl Store for Avg {
  [[gnu::always_inline]]
  fn store(self: &Self, old: i32, new: i32) -> i32 { return (old + new + 1) >> 1 }
}

/// The six-tap filter over one row: `h264_qpel_h_lowpass`. `src` starts two pixels before the first output.
fn sixTap<S: Store>(dst: &mut [u8], src: &[u8]) {
  const op: S = {}
  const s = src[..dst.len + 5]
  for (var x: usize = 0; x < dst.len; x++) {
    const v = (s[x + 2] + s[x + 3]) * 20 - (s[x + 1] + s[x + 4]) * 5 + s[x] + s[x + 5]
    dst[x] = @cast<u8>(op.store(dst[x], clipPixel<i32, Depth8>((v + 16) >> 5)))
  }
}
```

A closure that is passed to an `always_inline` function is inlined as well.

| C macro | Silk |
| --- | --- |
| a constant | `const` |
| an expression | a function with `[[gnu::always_inline]]` |
| `FFMIN`, `FFMAX`, `av_clip` | a generic function, or `a < b ? a : b` |
| code that declares variables of its caller (`OPEN_READER`) | a struct with methods, or a copy of the state that is written back |
| `#if CONFIG_SMALL` | drop one side |
| one macro that writes ten functions | one generic function, and ten entries in a table |

`OPEN_READER(re, gb)` keeps the position in locals and `CLOSE_READER` writes it back. An early `return` between them leaves the position unchanged. The comparison found exactly this in `get_interleaved_se_golomb`: look for such returns before porting, and work on a copy (`var next = *r`, then `*r = next`) where one exists.

## 8. Planes, slices and raw pointers

`av_core` gives a picture as `VideoFrame` with a `PlaneLayout` for each plane, and `row(plane, y)` to read. For writing blocks a codec wants more. The types below are in `packages/core/base/src/plane.silk`; this is their shortened form.

A pointer with a `linesize` is a **plane**: where row 0 starts, a signed stride and a size. One constructor checks that every row lies in the buffer. After that, asking for a row costs one comparison:

```silk
const MOST: i32 = 0x7FFFFFFF

/// Where the rows of a plane are in a buffer, in elements of `T`. `stride` is negative when the buffer holds the
/// lowest row first, as after `vflip`: then `first` is the start of the last row in memory.
pub struct PlaneLayout {
  pub first: usize,
  pub stride: isize,
  pub width: usize,
  pub height: usize,
}

impl PlaneLayout {
  /// Whether every row lies in a buffer of `len` elements.
  pub fn fits(self: &Self, len: usize) -> bool {
    if (self.width == 0 || self.height == 0 || self.width > len) return self.width == 0 || self.height == 0
    // As in FFmpeg, a line size is an `int`, so the products below stay in 64 bits.
    if (len > MOST || self.height > MOST || self.stride > MOST || self.stride < -MOST) return false
    const last = @cast<i64>(self.first) + @cast<i64>(self.stride) * @cast<i64>(self.height - 1)
    return self.first <= len - self.width && last >= 0 && last <= @cast<i64>(len - self.width)
  }

  pub fn flipped(self: &Self) -> Self {
    if (self.height == 0) return *self
    const last = @cast<i64>(self.first) + @cast<i64>(self.stride) * @cast<i64>(self.height - 1)
    return { @cast<usize>(last), -self.stride, self.width, self.height }
  }
}
```

```silk
/// Rows to write. `owned`, since a copy would be a second way to write the same rows. It borrows the buffer for `'a`, so the buffer cannot be freed, resized or read meanwhile.
pub owned struct PlaneMut<'a, T> {
  _row0: *T,
  _layout: PlaneLayout,
}

impl<'a, T> PlaneMut<'a, T> {
  pub fn over(data: &'a mut [T], layout: PlaneLayout) -> Option<Self> {
    if (!layout.fits(data.len)) return .None
    return .Some({
      ._row0 = unsafe { data.ptr + (layout.height == 0 ? 0 : layout.first) }, ._layout = layout
    })
  }

  pub fn width(self: &Self) -> usize { return self._layout.width }
  pub fn height(self: &Self) -> usize { return self._layout.height }

  /// Row `y`, or no elements below the last one.
  [[gnu::always_inline]]
  pub fn row(self: &mut Self, y: usize) -> &mut [T] {
    if (y >= self._layout.height) return {}
    // SAFETY: `over` checked that every row lies in the buffer.
    unsafe {
      return {
        .ptr = self._row0 + @cast<isize>(y) * self._layout.stride, .len = self._layout.width
      }
    }
  }

  /// The part at (`x`, `y`), for a block of a picture: `dst + y * linesize + x`.
  pub fn block(self: &mut Self, x: usize, y: usize, width: usize, height: usize) -> Option<PlaneMut<T>> {
    const l = &self._layout
    if (x > l.width || width > l.width - x || y > l.height || height > l.height - y) return .None
    return .Some({
      ._row0 = unsafe { self._row0 + (@cast<isize>(y) * l.stride + @cast<isize>(x)) },
      ._layout = { 0, l.stride, width, height },
    })
  }
}

/// Rows to read. Any number of them can exist at once.
pub struct Plane<'a, T> {
  _row0: *const T,
  _layout: PlaneLayout,
}

impl<'a, T> Plane<'a, T> {
  pub fn over(data: &'a [T], layout: PlaneLayout) -> Option<Self> {
    if (!layout.fits(data.len)) return .None
    return .Some({
      ._row0 = unsafe { data.ptr + (layout.height == 0 ? 0 : layout.first) }, ._layout = layout
    })
  }

  [[gnu::always_inline]]
  pub fn row(self: &Self, y: usize) -> &'a [T] {
    if (y >= self._layout.height) return {}
    // SAFETY: as in `PlaneMut.row`.
    unsafe {
      return {
        .ptr = self._row0 + @cast<isize>(y) * self._layout.stride, .len = self._layout.width
      }
    }
  }
}
```

Row 0 is the top row for a negative stride too, so no kernel knows about the sign. `'a` ties the plane to its buffer: the compiler refuses to free, resize or lend the buffer while the plane is in use.

**Which form for what:**

| A codec wants | Form |
| --- | --- |
| to write one block, and nothing else at that time | `plane.block(x, y, w, h)`, then `row(y)` |
| to call a function of `av_dsp` | `block.flat()`, which gives the slice, the place and the stride that these functions take |
| rows for each thread, with nothing outside of them | `Bands`: safe, a job takes its band once |
| slices or CTU rows side by side, with filters that reach over the border | `writer.shared<P>(i)` and `Progress` between the rows. Each access is `unsafe`; the comment says which progress makes it right |
| to read what it wrote itself in this picture, for intra prediction or intra block copy | the same block with room above and to the left, or `planeAsIs` |
| a reference | `picture.plane<P>(i, rows, env.waiter())`, asked for the lowest row that the filter touches |
| one field | `picture.field`, `startFields`, or `layout.field(parity)` for a frame of one's own |
| motion vectors, a segment map, modes of the picture before | `Table<T>`, with fields and progress as a picture has |
| room around the picture | none exists. `videoDsp8().emulatedEdge` completes a block, as `emulated_edge_mc` does, into a buffer with the **same stride** as the picture where the next function has one stride for both |

A field picture is given to `StepSink.picture` with the packet of its second field, when both have their task. Whoever waits for a field without one waits forever.

**Kernels take rows, not pointers.** Get one slice for each row and loop over it. The kernels that `av_dsp` has from C work on `Flat`, since C calls many of them with places in front of the block:

```silk
/// `put_pixels_clamped`-style kernel: the plane is unpacked to one slice for each row, and the loop runs over slices.
pub fn addClamped(dst: &mut PlaneMut<u8>, residual: &[i16]) {
  for (var y: usize = 0; y < dst.height(); y++) {
    const line = dst.row(y)
    const add = residual[y * line.len..][..line.len]
    for (var x: usize = 0; x < line.len; x++) {
      const v = line[x] + add[x]
      line[x] = @cast<u8>(v < 0 ? 0 : v > 255 ? 255 : v)
    }
  }
}
```

What this costs, in instructions for each pixel (measured before this repository: 64 x 64 or 4096 pixels, valgrind, x86-64 without `-march`):

| Kernel | Direct, slices | Direct, raw | LLVM, slices | LLVM, raw | C, clang -O3 |
| --- | ---: | ---: | ---: | ---: | ---: |
| add and clip | 10.11 | 10.13 | 4.54 | 4.49 | 4.95 |
| 8-tap vertical filter | 44.27 | 42.12 | 17.24 | 13.37 | 13.52 |
| median prediction (serial) | 16.76 | 16.75 | 21.01 | 21.00 | 23.32 |
| the same with `-fbounds-checks`: add and clip | 10.11 | 10.13 | 4.54 | 4.49 | |
| 8-tap vertical filter | 45.51 | 42.12 | 18.20 | 13.37 | |

- **Raw pointers buy almost nothing** on Direct (0 to 5 %) and at most a quarter on LLVM, in the filter with nine rows, where more overlap checks remain. Write slices first.
- Indexing one big slice with `y * stride + x` is as fast without checks, but costs 12.32 instead of 10.15 with them. A slice for each row costs nothing extra, since the check moves out of the inner loop.
- The gap to C on Direct comes from missing vectorization, not from the slices (item 13).

Slices are checked at `-O0` and with `-fbounds-checks`, also inside `unsafe`. **From `-O1` on there is no check**, and a wrong index from a damaged file reads or writes other memory. So check once at the boundary, where a size, position or stride comes from the file, and return `InvalidData`. Fuzz a build with `silk build -O3 -fbounds-checks`, which is fast and has the checks of `-O0`. Raw pointers are never checked.

**When `unsafe` is right:** where one check covers many accesses and slices cannot say so. The bit readers of `av_bits` are that case: the type `Padded` proves that 64 readable bytes follow the data, as `AV_INPUT_BUFFER_PADDING_SIZE` does by convention. `unsafe` turns no check off and costs nothing by itself; it only marks what the compiler cannot prove. Keep it to a few lines, inside a type with a safe interface, and write `// SAFETY:` with the reason.

```silk
/// Data with `PADDING` readable bytes behind it. A reader needs no bounds check for its loads, since this type can only be
/// made from storage that has them.
pub struct Padded<'a> {
  _start: *const u8,
  _len: usize,
}
```

Decoders and parsers get their data as `Padded`, and `Packet.padded()`, `Buffer.padded()`, `Joiner.join` and `CodecParams.extra()` give it. `after(n)` and `first(n)` are parts of it, which stay padded. Data that a codec writes itself, such as a NAL unit without
its escape bytes, goes to a `Vec<u8>` or an array with 64 more bytes, and `Padded.from(storage, len)` checks that they are there. `bytes()` is the plain slice.

```silk
/// `UPDATE_CACHE` and `GET_CACHE`: at least 25 bits from the position on, the first one at the top, or at the bottom of
/// a little-endian reader.
[[gnu::always_inline]]
pub fn cache(self: &Self) -> u32 {
  // SAFETY: `skip` keeps `_index` at or below `_bits + 8`, so this ends 5 bytes into the padding.
  var word: u32 = 0
  unsafe {
    _ = @memcpy(@cast<*void>(&mut word), @cast<*const void>(self._data._start + (self._index >> 3)), 4)
  }
  static if (Type.same<Order, LittleEndian>()) { return word >> (self._index & 7) }
  else { return bswap32(word) << (self._index & 7) }
}
```

**Vectors of sound** go through `floatDsp<f32>()`, `fixedDsp()` and `scaleDsp<f32>()`. They take slices of one length and need no pointer. `overlap` with a source inside the output is `overlapInPlace`, since a slice to write and one to read cannot be the same memory.

**SIMD.** `std.simd.vector` has fixed vectors of 128 and 256 bits for integers and floats, with the same code for all targets:

```silk
/// One row of `add_residual` for 8 bits: 16 pixels at a time, then the rest one by one. No `unsafe`:
/// `load` and `store` check that the whole vector lies in the slice, and the loop condition makes these checks go.
pub fn addRow(line: &mut [u8], residual: &[i16]) {
  const n = line.len < residual.len ? line.len : residual.len
  const top = I16x8.splat(255)
  const zero = I16x8.splat(0)
  var x: usize = 0
  for (; n - x >= 16; x += 16) {
    const px = U8x16.load(line, x) |> Option.unwrapOr({})
    const low = I16x8.load(residual, x) |> Option.unwrapOr({})
    const high = I16x8.load(residual, x + 8) |> Option.unwrapOr({})
    const a = px.widenLow<u16>().bitcast<i16>().add(low).maximum(zero).minimum(top)
    const b = px.widenHigh<u16>().bitcast<i16>().add(high).maximum(zero).minimum(top)
    _ = a.narrowTruncate<i8>(b).bitcast<u8>().store(line, x)
  }
  for (; x < n; x++) {
    const v = line[x] + residual[x]
    line[x] = @cast<u8>(v < 0 ? 0 : v > 255 ? 255 : v)
  }
}
```

On LLVM this is 1.27 instructions for each pixel, against 4.95 for the scalar C code that clang vectorizes. On Direct it was 42.71 with release 12363, which had no instruction for the minimum and maximum of `i16`; 12960 has it. Write it this way all the same. The scalar version stays next to it as the reference for its test.

## 9. Buffers, frames and references

- `Buffer` (`AVBufferRef`) is shared bytes, aligned to 64 with `PADDING` zero bytes behind them. `share()` is `av_buffer_ref`. `bytesMut()` is `.None` while somebody else owns
  the bytes too, so writing to a shared frame is not possible by accident.
- `Packet`, `AudioFrame` and `VideoFrame` are owned structs over a `Buffer`. Their `share()` costs a counter. Dropping them is `av_frame_unref`.
- A picture that others wait for is a `Picture`, with one `PictureWriter` or one for each field. Only the writer can change samples, and only `plane(i, rows, waiter)` reads them, after it waited. `finish` gives the `VideoFrame`. A table that
  the next picture needs, such as motion vectors, is a `Table`. For threads inside one plane there is `Bands`, which lends disjoint rows.
- `FramePool` gives pictures of a size that is rounded up to blocks. The samples are those of an older picture, as in C. What is to be cut off goes to `crop`, with `DECODER_EXPORTS_CROPPING`.
- Times are `Option<i64>`. There is no `AV_NOPTS_VALUE`: `.None` cannot be added to a number by mistake.
- Lists of structs that point at each other, such as DPB entries, use an index into an array.

## 10. Errors

One `Error` type for all packages, small and `Copy`, in `packages/core/base/src/error.silk`. `errorText` gives the text that FFmpeg has for it.

```silk
// C: if ((ret = parse_header(...)) < 0) return ret;
fn frameSize(b: &[u8]) -> Result<usize, Error> {
  if (b.len < 2) return .Err(.InvalidData)
  const n = @cast<usize>(b[0]) << 8 | b[1]
  if (n > b.len - 2) return .Err(.InvalidData)
  return .Ok(n)
}

fn copyPayload(a: AllocRef, b: &[u8]) -> Result<Vec<u8>, Error> {
  const n = try frameSize(b)
  return Vec<u8>.fromSlice(a, b[2..2 + n]) |> Result.mapErr(noMemory)
}
```

| C | Silk |
| --- | --- |
| `if (ret < 0) return ret;` | `try` |
| `return AVERROR_INVALIDDATA;` | `return .Err(.InvalidData)` |
| `AVERROR(ENOMEM)` after an allocation | `try (Vec.new... \|> Result.mapErr(noMemory))`; the parentheses are needed |
| a result `>= 0` that means a size | `Result<usize, Error>` |
| `AVERROR(EAGAIN)`, `AVERROR_EOF` as an answer | an enum, see below |
| `-1` for "no such code" | `Option<T>` |
| an error that is only logged, then concealed | a counter or flag in the state, and go on |
| `av_assert0` for something a file can cause | an error |

`receive_frame` has three good answers, and "try again" is not a failure: as an `Err`, `try` would carry it out of the function.

Here decoders give frames to a sink, so most code never meets this. Where an answer has to be pulled, it is an enum such as
`enum Received<T> { NeedsInput, End, Frame(T) }`, inside `Result`.

**Cost.** In a port of the Golomb reader, `readUe` with a `Result` takes 31.76 instructions for each byte on LLVM, and the C function that returns a plain `int` 26.54. That is fine for a syntax element. A reader for single bits returns the value alone and lets the caller ask `left() < 0` once for each block, as FFmpeg does.

`Error` has no conversion in `try`, so an allocation is `try (Vec<u8>.zeroed(a, n) |> Result.mapErr(noMemory))`.

**Effects.** An `effect fn` names what it needs from outside. This repository passes `Env` and `Input` instead, since both must be callable from C and WebAssembly and a codec needs nothing else.

## 11. Allocation and cleanup

Everything that allocates takes an `AllocRef`, and nothing in a library picks an allocator. Data that crosses threads takes a `SyncAllocRef`. The program chooses once.

**`goto fail` goes away.** Each allocation is owned by a field or a local. A `try` that leaves the function frees what was made before it, last one first:

```silk
// C: decode_init with av_calloc, `goto fail`, and decode_end that frees each table. Every owner is a field, so an
// error on the way frees what was made before it, and the end of the decoder frees the rest. There is no `close`.
pub owned struct Tables {
  blockType: Vec<u8>,
  motion: Vec<i16>,
  width: usize,
}

impl Tables {
  pub fn new(a: AllocRef, width: usize, height: usize) -> Result<Self, Error> {
    if (width == 0 || height == 0 || width > 16384 || height > 16384) return .Err(.InvalidData)
    const blocks = ((width + 15) / 16) * ((height + 15) / 16)
    return .Ok({
      .blockType = try (Vec<u8>.zeroed(a, blocks) |> Result.mapErr(noMemory)),
      .motion = try (Vec<i16>.zeroed(a, blocks * 2) |> Result.mapErr(noMemory)),
      .width = width,
    })
  }
}

fn noMemory(e: AllocError) -> Error { return .OutOfMemory }
```

Other things that must be undone get a small guard with `Drop`:

```silk
// C: work that must be undone on every path, such as `s->in_frame = 0`. A value with `Drop` does it.
owned struct FrameGuard<'a> { inFrame: &'a mut bool }

impl<'a> Drop for FrameGuard<'a> {
  fn drop(self: &mut Self) { *self.inFrame = false }
}

fn decodeFrame(inFrame: &mut bool, packet: &[u8]) -> Result<u32, Error> {
  *inFrame = true
  const guard: FrameGuard = { inFrame }
  if (packet.len < 4) return .Err(.InvalidData)
  return .Ok(packet[0])
}
```

For the remaining kinds of `goto`: a jump out of nested loops becomes a function with `return`, since `break` takes no label. `goto` itself works, except across values with `Drop` (`V0081`). Use it where nothing else is as clear, such as a state machine.

**Scratch memory** of a packet comes from an arena, which replaces `av_fast_malloc`:

```silk
// Scratch memory of one packet: the arena keeps its memory from packet to packet and frees all of it at the end.
fn sumDeltas(arena: &mut ArenaAllocator, packet: &[u8]) -> Result<i32, AllocError> {
  _ = resetRetainingCapacity(arena)
  const deltas = try allocSlice(arena, packet.len, 0)
  for (var i: usize = 1; i < packet.len; i++) deltas[i] = packet[i] - packet[i - 1]
  var sum = 0
  for (var i: usize = 0; i < deltas.len; i++) sum += deltas[i]
  return .Ok(sum)
}
```

Check sizes from a file against a limit **before** allocating, and multiply in `usize` or `u64`, not in `i32`. `Vec.zeroed` takes every type for which `Type.isZeroable` is true, such as numbers and structs of them; for others use `try (v.pushRepeated({}, n) |> Result.mapErr(noMemory))`.

## 12. Threads

Keep threads out of components. A decoder says what can run side by side and calls `forEach(env.jobs, count, &job)`; the program gives the executor: `Threads` of `av_native`,
or `Sequential`, which is also the one for WebAssembly today (item 9).

- A `Job` is shared by all threads, so it holds what they read, and `Bands` or atomics for what they write. The compiler checks that: `forEach` wants `Sync`.
- A job with a type parameter, such as one for `u8` and `u16`, cannot be an `impl Job` (item 14). It is a function: `forEachOf(env.jobs, count, &state, row<u16>)`.
- Jobs begin in the order of their indexes. So a row may wait for the row above it, as in WPP, and for nothing with a higher index.
- `worker` is a number below `workers()`. Use it to choose scratch memory, as `threadnr` in C.
- Waiting for another thread is only for `Progress`, with the `Waiter` that the executor provides.
- **Several packets at once** are for a `StepDecoder`: `begin` reads headers in order and gives tasks. A task may wait for tasks that started before it and for nothing else, or a program with few threads hangs. `Sequential` runs a task at
  once and stops the program when one would have to wait, so a wrong order shows without threads. [ARCHITECTURE.md](ARCHITECTURE.md), section 5, says how the large codecs fit.
- The result must not depend on the number of threads. `packages/native` tests this with the executor, and FATE does it for codecs.

## 13. Tests

Tests stand at the end of the module that they test and see its private parts. `test import` keeps their imports out of the program.

```silk
test "short codes, a long one and one without an end" {
  // 1, 010, 011, 00100, 00000000100000001 (256), then zeros only.
  var storage: [80]u8 = { 0xA6, 0x40, 0x08, 0x08 }
  var r = expectOk(BitReader<BigEndian>.new(expectSome(Padded.from(storage[..], 16))))
  expectEqual(expectOk(readUe(&mut r)), 0u32)
  expectEqual(readSe(&mut r), 1)
  expectEqual(readSe(&mut r), -1)
  expectEqual(readUe31(&mut r), 3u32)
  expectEqual(expectOk(readUe(&mut r)), 256u32)
  expectEqual(expectErr(readUe(&mut r)), Error.InvalidData)
}
```

- `silk test -m conformance --filter WORD` runs the tests of all packages whose name contains the word. A package needs no `tasks.silk` for that. Tests in a file of their own are found when
  `src/lib.silk` has a line `test import that_file`. Such a file imports the modules it tests, not `lib`.
- Add `--leak-check` for everything that allocates, and give `testAlloc()` to the code. Run `-O0`, where slices are checked, and `-O3`.
- A test in a package reads no files, since it runs in another directory. Tests with files are cases of FATE, or stand in `tests/conformance`.
- `expectOk`, `expectErr` and `expectSome` return what is inside. `expectEqual` compares two values of the same type, so write `3u32`.
- One test for one promise: a value from the standard or from FATE, the largest and the smallest input, and damaged input. Compare whole files in the comparison with C, not in unit tests.
- A test with a time limit, a random seed from the clock or a file from the network is not a test of the port.

## 14. WebAssembly

Every package must build for `wasm32-unknown-unknown`, except `packages/native` and the native programs `apps/ffmpeg`, `apps/ffprobe` and `apps/seek`. `silk build` in the root builds all programs, so a package that is in `av_all` and does not fit fails there.

- No `std.os`, no files and no threads. The locks of `std.sync` compile, and nobody else ever holds one.
- `usize` has 32 bits. Sizes and offsets in files are `u64`, and a size is checked before it becomes `usize`.
- `sin`, `pow`, `exp` and the others are in `std.math` for every target. In `f32` and for 32-bit tables they give the bits of glibc with the functions that
  [TESTING.md](TESTING.md#mathematics) names. In `f64` a few results differ in the last bit.
- `std.simd` becomes `v128` on both backends.
- There is one stack of 1 MiB. With the compiler 13290 it is 64 KiB from LLVM, and more than that writes over constants without a word (`wasm_llvm_stack`). Put more than a few KiB on the heap or in the state.
- A module cannot catch a panic. It ends the instance, so damaged input must be an `Error`.

## 15. Comparing with C

`tools/reference/*.c` are small programs that link the untouched libraries of FFmpeg and print what a function gives for many inputs. The output is checked in as a table or a
checksum, and a test in the package compares. `core.c` does this for rational numbers, channel layouts and formats, `pcm.c` for all PCM codecs, `resample.c` for conversions and `seek.c` for seeking.

For readers and kernels, link the C file itself with the Silk one and compare in one process, call by call. Give both damaged input: random bytes, cut-off files and headers with
one field changed. Where the port must differ, because C has undefined behavior there, write it down in the comment at the top of `src/lib.silk`.

An example from a port of `libavcodec/golomb.h`: 8,000,000 reads over 20,000 random buffers found one difference that reading the code had missed, the early `return` of section 7.

## 16. Vectors

`packages/core/base/src/simd.silk` has what kernels share: loads and stores of 16, 8 and 4 bytes, samples of 8 or 16 bits as numbers of 16 bits, turned blocks and shifts. One source serves
Direct, LLVM and wasm with 128 bits. Measure first (`tools/bench/run.py`), and write a kernel for what a profile shows.

**The numbers stay those of C.** The scalar code stays too: for the depths and sizes that the kernel does not take, and as what a test compares with.

- 16 bits are enough for a transform only up to some size of the input. `tools/tables/vp9_transforms.py` works that limit out, and `_addVectors` of `av_vp9` leaves a block above it to the scalar code. A test needs input at the limit: files do not have it.
- C stores a sum in an `int16_t` more often than it seems (`block[0] += 32` in H.264). It wraps there, and so must the kernel.
- The order of additions of floats counts. Put results that do not depend on each other side by side, as `fourSums` of `av_resample` does, not parts of one sum.
- A search for the best of many can skip 4 at once if none is better than the best so far.
- A kernel that reads or writes more than C does goes past the end of a plane sooner or later. The build with bounds checks finds it (`silk build -O3 -fbounds-checks`), equal output does not.

**Three builds have to work, and the usual commands make only the first.** In `apps/web`:

- `silk build` makes the default module.
- `silk build --target web_scalar` makes the one for engines without SIMD. Direct takes each vector operation apart there, and the kernels made that module up to 9 times as slow. So the scalar code stays in
  the package, and `HAS_VECTORS` of `av_core` leads to it: `static if (!HAS_VECTORS) { return findDirByOne<P>(...) }`. Generic code behind it is only checked when this target is built, which takes 10 s.
- `silk build --target web_llvm` takes 9 minutes, and is the only one that finds a kernel that LLVM cannot compile for wasm (`wasm_multiply_high`).

**What makes the difference on Direct**, which makes the default modules and quick builds ([COMPILER.md](COMPILER.md) has the items):

- Direct inlines up to a limit for each caller. Kernels are small functions with `[[gnu::noinline]]`, and helpers from another module are `always_inline` with a type parameter, even one that they do not need.
- `r[i] = r[k]` for vectors in arrays is slow: `take` and `put` for values, `loadInto` and `storeFrom` for copies.
- A vector of `f32` that a loop keeps from round to round is an `I32x4` with the same bits.
- On wasm, shift by constants. 32-bit numbers in arrays are `I16x8` with `takeWide` and `putWide`.
- Products of 16-bit numbers in pairs, `multiplyAddPairs`, are one instruction everywhere. A 32-bit `multiply` is several on x86-64 without SSE4.1.
