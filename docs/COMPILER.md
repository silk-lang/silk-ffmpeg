# Work for the Silk compiler and standard library

Where Silk lacks something, is wrong or is slow, it is fixed in Silk. The port may go around it until then, with `TODO(silk N)` at the
place, where N is an item below. The table is in the order of what the items hold up: wrong results first, then what a
milestone of [ROADMAP.md](ROADMAP.md) cannot do without, then speed, then comfort. A number is a name for `TODO(silk N)` and never changes.

- **The port needs release 12960** or a later one, and every reproducer was run on 12960-7ebb5c2885fd. It repaired 26 of them, items 1 to 7, 10, 15 and 25 among them, and their detours are out of the port. No item stops the next milestone. The
  sizes and timings below are from 12363-952ecb15c3dd unless they say otherwise.
- `sh compiler-items/run.sh [NAME...]` runs every reproducer and prints what it does now. Run it after an update of the compiler. When an
  item is fixed, search for its `TODO(silk N)`, take the detour out, and delete the reproducer and the item.
- "Likely place" comes from reading the compiler, below `compiler/src` unless it starts with `stdlib`. Only the fixes that say "tried" were
  tried, in a private copy.
- Gains and timings marked * are from the measurements before this repository. They were not measured again for this list.

| # | Item | Reproducer in `compiler-items/` | Kind | Milestone | Blocks it? |
| -: | - | - | - | - | - |
| 8 | CPU target for one function, on Direct | `dispatch` | missing | 4 | no, LLVM has it, and releases use LLVM |
| 9 | Threads on wasm | `wasm_atomics` | missing | 4 | **yes**, parallel decoding in browsers |
| 11 | Tests cannot run on wasm | `test_on_wasm` | tools | 1 | no, node runs whole files |
| 12 | A private function in an inlined one stops inlining | `inline_private` | speed | 2 | no |
| 13 | Direct leaves pixel loops scalar | `pixel_loop` | speed | 4 | no, releases use LLVM |
| 14 | Owner of a `dyn` value, `dyn A + B`, generic implementations | `dyn_field`, `dyn_sync`, `generic_impl`, `default_methods`, `array_method` | language, bug | 1 | no |
| 16 | Alignment and widths on fields and locals | `field_attributes` | language | 2 | no |
| 17 | `sin` at compile time; the address of one `const` in a `const` | `ctfe_sin`, `const_address` | language | 2 | no |
| 18 | Numbers as generic parameters, constants of a type | `const_generic`, `assoc_const` | language | 2 | no |
| 19 | Zeroed structs, split borrows, scratch arrays | `zeroed_struct`, `split_borrow`, `uninit_scratch` | library, borrow checker | 2 | no |
| 20 | Package commands | `package_test` | tools | 1 | no |
| 21 | Small gaps in the library | | library | 1 | no |
| 22 | Size of programs | `duplicate_drops`, `llvm_data_sections`, `wasm_dependency_exports` | size | 2 | no |
| 23 | Names for profiles | `wasm_names` | tools | 2 | no |

**Order of work.** `wasm_stale_array` comes first: it is wrong code without a word. Then `wasm_llvm_stack`, which is wrong too and one line. Then `duplicate_drops`, which makes every module larger. 11, 14 and 20 are what every person who ports a package meets.

**Found while core was written, without a number yet.** Each has a reproducer with the name in `compiler-items/`, whose first comment says what is expected. `TODO(silk NAME)` marks the detour.

| Name | What happens | Kind | In the port |
| - | - | - | - |
| `wasm_stale_array` | Direct wasm at `-O3`: an array that starts as zeros has what an earlier call left on the stack | **wrong code** | `lsp.silk` of `av_dsp` does not read that element. The most urgent of these |
| `wasm_llvm_stack` | A wasm module of LLVM has a stack of 64 KiB, Direct gives 1 MiB. What needs more writes over constants without a trap. `-Wl,-z,stack-size=N` is taken and does nothing | **wrong code**, blocks modules from LLVM | none that helps: `av_h264` keeps large values on the heap (`Boxed`), but the scaler and others need more. `av_llvm.wasm` fails 80 cases of FATE for it, and none of them with a stack of 1 MiB, tried by changing the finished module. `linkWasmFreestandingWithOptions` in `c/target_link.silk` gives `-z stack-size=1048576` for tests; it should for every module |
| `u128_wasm` | 128-bit multiplication and division do not link on wasm with LLVM. Direct has them | missing | `rescale` in `av_core` has the loop of FFmpeg |
| `unused_module` | A module of a library of which a program uses nothing is not looked at, so `silk build` and `silk test` succeed with errors in it | tools | `tools/facades.py` compiles what each facade exports |
| `generic_import` | A generic method that uses a name without importing it compiles when its caller imports that name | wrong, silent | none |
| `const_fn_mut_slice` | A `const fn` cannot fill a table through a `&mut` slice | bug | `Vlc` is built when a codec opens |
| `const_array_argument` | A `const` array is refused where a generic function takes an array by value | bug | `error_resilience.silk` uses `var` |
| `mut_reload` | What is behind one `&mut` is loaded again after a store through another | speed | bit readers are copied to a local in hot loops |
| `array_element` | A generic method whose parameter is an array by value is refused: `Vec<[32]u8>.pushRepeated` | bug | `ffv1/src/header.silk` has a struct around the array |
| `const_rows` | A `const` array of rows is refused as a slice of rows, `&[[2]u8]`, with a message that names the same type twice | bug | the codes of SBR and PS in `av_aac` are two tables |
| `wasm_pixel_loop` | Direct for wasm leaves a filter between eight rows scalar. It makes vectors of it on x86-64, and of the same filter along a row on both | speed | `_mixSamples` of `av_vp9` takes the most time of VP9 in the default module |
| `inline_instance` | An `always_inline` function without type parameters stays a call: on Direct where an instance of a generic function of another module calls it, on Direct wasm where it is large or reads a table (320 values for all of a caller, `wasm_inline.silk`), on wasm with LLVM from every other module unless `-flto` is given | speed | such functions have a type that they do not need: `CabacDecoder.read` of `av_bits`, `edges.silk`, `filter.silk` and `idct.silk` of `av_h264`. The LLVM module of `apps/web` has `-flto` |

## 8. CPU target for one function

`[[gnu::target("avx2")]]` works on LLVM: 129 instructions with `ymm`. On Direct it has no effect.

## 9. Threads on wasm

`@atomicFetchAdd` compiles to a load, an add and a store. `-pthread` is refused by Direct and gives an unshared memory on LLVM *. `driver/wasm_link.silk` has code for shared memory.
Needed: flags, atomic opcodes, and wait and notify in `std.sync`. Until then `Env` gets the `Sequential` executor on wasm.

## 11. Tests cannot run on wasm

`silk test` says that tests run on this machine. A build with `--test` for wasm is refused by Direct and stops in `std.os` on LLVM. So a vector kernel for wasm
can only be tested through whole files, which `apps/web/test.mjs` does. Likely place: `lang/driver.silk` near 6088, `lang/options.silk`, `stdlib/testing`.

## 12. Inlining

An `always_inline` function that calls a private one is not inlined from another module, on both backends. The range encoder and decoder have a `pub` helper with an underscore because of it.

## 13. Pixel loops on Direct

`pixel_loop` has no vector instruction on Direct and 16 lines with vector registers on LLVM. Of 18 loop shapes, LLVM made all into vectors and Direct left the five
most common of codecs scalar *: round, shift and clip to 8 bits; add in place; absolute differences with a branch; 16-bit multiply and shift; float to `i16`.

## 14. Interfaces

- `dyn_field`: naming `*dyn Decoder` in a struct needs `unsafe`, and there is no owner for a value behind an interface. `packages/core/base/src/owner.silk` is one for the port,
  and each plug-in interface has a few lines around it. **Expected:** `Owned<dyn Decoder>` in the library.
- `dyn_sync`: `&(dyn Job + Sync)` does not parse, so `Executor._run` is `unsafe`. `lang/parser/typespec.silk` near 4136.
- `generic_impl`: `impl<D> Decoder for State<D>` is refused, by design, since implementations could overlap. A narrow rule would do: allowed in the module
  of the type when it is the only one for that interface.
- `default_methods`: a method with a body in an interface does not parse, except in `ambient` interfaces. The interfaces of components are full of methods that
  most components do not need. Until then the port has small interfaces with few methods, and flags in the description of a component.
- `array_method`: calling a method of an interface on a field `[4]u8` through `&T` says that the array has no such method. Through `&mut T` it works.

## 16. Alignment and widths

Silk has no form for a bit field, an aligned field or an aligned local. FFmpeg has 774 aligned declarations *. Likely place: `parseSilkStructFieldDecl` in `lang/parser/typespec.silk:1454`.

## 17. Constants

- `ctfe_sin`: functions of `std.math` cannot run at compile time, and an evaluation ends after 2,000,000 steps, which is too few for all tables of one transform.
- `const_address`: `const ENTRY: Entry = { .desc = &DESC }` is refused, so lists hold copies of descriptors. A slice of a constant array, `ITEMS[..]`, works in a constant.

## 18. Numbers in generics

`fn sum<const N: usize>`, and constants and `const fn` in an `impl`, do not parse. Block sizes and bit depths need an empty type each. Affects the template files of H.264, HEVC, VP9 and swscale.

## 19. Memory helpers

- `zeroed_struct`: `Vec.zeroed` wants integers, though `Type.isZeroable` knows more (`stdlib/collections/vec.silk:160`).
- `split_borrow`: the library has no `splitAt` for `&mut [T]`, and one written by hand cannot give its first half to a thread and go on with the rest.
- `uninit_scratch`: an array cannot be left without a value. Clearing 9 KB took about 51 ns, 2% of a 32x32 block *.

## 20. Package commands

`silk test FILE` in a package does not see the packages of `silk.toml`, so `tests/conformance` imports all packages and
runs their tests. A program with a manifest
cannot choose a platform on the command line, since `--target` is the name of a build target; `apps/web/tasks.silk` is there for that.

## 21. Small gaps in the library

- `std.fs` has no file for random reads and writes. `packages/native/src/file.silk` declares the functions of C.
- `Option` and `Result` have no `isSome`, `isNone` or `expect`; `try` does not convert errors; no once-cell; no signed atomics; `break` takes no label.

## 22. Size of programs

- `duplicate_drops`: each module that lets go of a value brings a copy of the function that frees it, and so do the instances of generic functions. In a player for WAV from
  LLVM that was 21 of 227 KB of code. The linkers could keep one of the functions with the same name and the same bytes.
- `llvm_data_sections`: a native program from LLVM keeps constants that nothing uses. It costs size, once programs link few of many packages.
- `wasm_dependency_exports`: only the entry can export, so `apps/web/src/main.silk` has all exported functions, and `apps/player/src/main.silk` repeats those of a player.

## 23. Names for profiles

- `wasm_names`: Direct writes no names of functions into a module, and has no option for it, though its linker can. A list of what makes a module large has to come from LLVM.
- Private functions have hashes for names in profiles, and Valgrind 3 does not load the symbols of these programs *.
