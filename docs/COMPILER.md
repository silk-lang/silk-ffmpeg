# Work for the Silk compiler and standard library

Where Silk lacks something, is wrong or is slow, it is fixed in Silk. The port may go around it until then, with `TODO(silk N)` at the
place, where N is an item below. The table is in the order of what the items hold up: wrong results first, then what a
milestone of [ROADMAP.md](ROADMAP.md) cannot do without, then speed, then comfort. A number is a name for `TODO(silk N)` and never changes.

- **The port needs release 13080** or a later one, and every reproducer was run on 13080-67ce11dc902f. It repaired 17 of them, with items 11 and 12, and their detours are out of the port. No item stops the next milestone. The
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
| 13 | Direct leaves some loops scalar | `pixel_loop` | speed | 4 | no, releases use LLVM |
| 14 | Owner of a `dyn` value, generic implementations | `generic_impl` | language, library | 1 | no |
| 16 | Alignment and widths on fields and locals | `field_attributes` | language | 2 | no |
| 17 | `sin` at compile time | `ctfe_sin` | language | 2 | no |
| 18 | Numbers as generic parameters, constants of a type | `const_generic`, `assoc_const` | language | 2 | no |
| 19 | Scratch arrays | `uninit_scratch` | language | 2 | no |
| 20 | Package commands | | tools | 1 | no |
| 21 | Small gaps in the library | | library | 1 | no |
| 22 | Size of programs | `duplicate_drops`, `llvm_data_sections`, `wasm_dependency_exports` | size | 2 | no |
| 23 | Names for profiles | `wasm_names` | tools | 2 | no |

**Order of work.** `wasm_llvm_stack` comes first: it is wrong code without a word, and one line. Then `duplicate_drops`, which makes every module larger. `default_method_export` and 14 are what every person who ports a package meets.

**Found while core was written, without a number yet.** Each has a reproducer with the name in `compiler-items/`, whose first comment says what is expected. `TODO(silk NAME)` marks the detour.

| Name | What happens | Kind | In the port |
| - | - | - | - |
| `default_method_export` | A method with a body in an interface is not found when the interface comes through the `pub import` of another module: "is missing and has no body in the interface". So a component cannot leave out what `av_core` gives it | bug | each component has an empty `drain`, `flush` and `seek` |
| `wasm_llvm_stack` | A wasm module of LLVM has a stack of 64 KiB, Direct gives 1 MiB. What needs more writes over constants without a trap. `-Wl,-z,stack-size=N` is taken and does nothing | **wrong code**, blocks modules from LLVM | none that helps: `av_h264` keeps large values on the heap (`Boxed`), but the scaler and others need more. `av_llvm.wasm` fails 658 cases of FATE for it, and none of them with a stack of 1 MiB, tried by changing the finished module. `linkWasmFreestandingWithOptions` in `c/target_link.silk` gives `-z stack-size=1048576` for tests; it should for every module |
| `mut_reload` | On LLVM, what is behind one `&mut` is loaded again after a store through another. Direct does it once | speed | bit readers are copied to a local in hot loops |
| `const_rows` | A `const` array of rows is refused as a slice of rows, `&[[2]u8]`, with a message that names the same type twice | bug | the codes of SBR and PS in `av_aac` are two tables |
| `wasm_pixel_loop` | Direct for wasm leaves a filter between eight rows scalar. It makes vectors of it on x86-64, and of the same filter along a row on both | speed | `_mixSamples` of `av_vp9` takes the most time of VP9 in the default module |
| `vector_copy` | Direct copies a vector of 128 bits from one place in memory to another in two halves. The next load of all of it waits for both | speed | `take`, `put`, `loadInto` and `storeFrom` of `av_core` |
| `float_vectors` | Direct loads and stores a vector of `f32` number by number, and takes one apart that a loop keeps from round to round. The same bits as `i32` stay in a register. Repaired after 13290, for wasm as well (`07fc467` and `3c2f10d` of silk-lang/silk) | speed | `load` and `store` of `av_core`; loops of `av_aac_enc` and `av_resample` keep `f32` as `i32` |
| `wasm_word_load` | Direct for wasm loads a vector of numbers of 32 bits one by one, but not one of 16 bits | speed | `load`, `store`, `takeWide` and `putWide` of `av_core` |
| `wasm_widen_load` | Direct for wasm loads 8 bytes that become numbers of 16 bits one by one | speed | `loadWords` of `av_core` |
| `wasm_vector_shift` | Direct for wasm shifts by a count that is no constant lane by lane | speed | `shiftBy` of `av_core` multiplies; kernels have a constant count where they can |
| `wasm_multiply_high` | LLVM for wasm ends at `multiplyHigh` of numbers that were bytes with a factor that is no constant: "Do not know how to widen the result of this operator!". It names no file, and comes after minutes in a large module | bug, no module | `multiplyByteHigh` of `av_core` |
| `wasm_float_to_int` | Direct for wasm turns 4 floats into whole numbers one by one | speed | `wholeOf` of `av_aac_enc` adds 2^23 |
| `inline_instance` | An `always_inline` function without type parameters stays a call: on Direct where an instance of a generic function of another module calls it, on Direct wasm where it is large or reads a table (320 values for all of a caller, `wasm_inline.silk`), on wasm with LLVM from every other module unless `-flto` is given | speed | such functions have a type that they do not need: `CabacDecoder.read` of `av_bits`, `edges.silk`, `filter.silk` and `idct.silk` of `av_h264`. The LLVM module of `apps/web` has `-flto` |

## 8. CPU target for one function

`[[gnu::target("avx2")]]` works on LLVM: 129 instructions with `ymm`. On Direct it has no effect.

## 9. Threads on wasm

`@atomicFetchAdd` compiles to a load, an add and a store. `-pthread` is refused by Direct and gives an unshared memory on LLVM *. `driver/wasm_link.silk` has code for shared memory.
Needed: flags, atomic opcodes, and wait and notify in `std.sync`. Until then `Env` gets the `Sequential` executor on wasm.

## 13. Loops on Direct

`pixel_loop` has no vector instruction on Direct and 5 on LLVM. 13080 makes vectors of the four other loops that codecs have most: round, shift and clip to 8 bits; add in place; absolute differences with a branch; 16-bit multiply and shift.
Of 18 loop shapes, LLVM made all into vectors *; the 13 others were not looked at again.

## 14. Interfaces

- There is no owner for a value behind an interface. `packages/core/base/src/owner.silk` is one for the port, and each plug-in interface has a few lines around it. **Expected:** `Owned<dyn Decoder>` in the library.
- `generic_impl`: `impl<D> Decoder for State<D>` is refused, by design, since implementations could overlap. A narrow rule would do: allowed in the module
  of the type when it is the only one for that interface.

## 16. Alignment and widths

Silk has no form for a bit field, an aligned field or an aligned local. FFmpeg has 774 aligned declarations *. Likely place: `parseSilkStructFieldDecl` in `lang/parser/typespec.silk:1454`.

## 17. Constants

- `ctfe_sin`: functions of `std.math` cannot run at compile time, and an evaluation ends after 2,000,000 steps, which is too few for all tables of one transform.

## 18. Numbers in generics

`fn sum<const N: usize>`, and constants and `const fn` in an `impl`, do not parse. Block sizes and bit depths need an empty type each. Affects the template files of H.264, HEVC, VP9 and swscale.

## 19. Memory helpers

- `uninit_scratch`: an array cannot be left without a value. Clearing 9 KB took about 51 ns, 2% of a 32x32 block *.

## 20. Package commands

A program with a manifest
cannot choose a platform on the command line, since `--target` is the name of a build target; `apps/web/tasks.silk` is there for that.

## 21. Small gaps in the library

- `std.fs.File` reads at any place and does not write. `packages/native/src/file.silk` declares the functions of C.
- `Option` and `Result` have no `isSome`, `isNone` or `expect`; `try` does not convert errors; no once-cell; no signed atomics; `break` takes no label.

## 22. Size of programs

- `duplicate_drops`: each module that lets go of a value brings a copy of the function that frees it, and so do the instances of generic functions. In a player for WAV from
  LLVM that was 21 of 227 KB of code. The linkers could keep one of the functions with the same name and the same bytes.
- `llvm_data_sections`: a native program from LLVM keeps constants that nothing uses. It costs size, once programs link few of many packages.
- `wasm_dependency_exports`: only the entry can export, so `apps/web/src/main.silk` has all exported functions, and `apps/player/src/main.silk` repeats those of a player.

## 23. Names for profiles

- `wasm_names`: Direct writes no names of functions into a module, and has no option for it, though its linker can. A list of what makes a module large has to come from LLVM with `-g1`.
- Private functions have hashes for names in profiles, and Valgrind 3 does not load the symbols of these programs *.
