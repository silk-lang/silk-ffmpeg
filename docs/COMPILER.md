# Work for the Silk compiler and standard library

Where Silk lacks something, is wrong or is slow, it is fixed in Silk. The port may go around it until then, with `TODO(silk N)` at the
place, where N is an item below. The table is in the order of what the items hold up: wrong results first, then what a
milestone of [ROADMAP.md](ROADMAP.md) cannot do without, then speed, then comfort. A number is a name for `TODO(silk N)` and never changes.

- **The port builds with the compiler of today**, release 12510-3a453827c733. Every reproducer was run on it, and again after the packages of milestone 1 were merged: none is repaired. No item stops the next milestone. The sizes and timings below
  are from 12363-952ecb15c3dd unless they say otherwise.
- `sh compiler-items/run.sh [NAME...]` runs every reproducer and prints what it does now. Run it after an update of the compiler. When an
  item is fixed, search for its `TODO(silk N)`, take the detour out, and delete the reproducer and the item.
- "Likely place" comes from reading the compiler, below `compiler/src` unless it starts with `stdlib`. Only the fixes that say "tried" were
  tried, in a private copy.
- Gains and timings marked * are from the measurements before this repository. They were not measured again for this list.

| # | Item | Reproducer in `compiler-items/` | Kind | Milestone | Blocks it? |
| -: | - | - | - | - | - |
| 1 | A zeroed `const` array of atomics is read-only memory | `const_atomic` | wrong code, crash | 1 | no, `var` works |
| 2 | Float to integer depends on the backend | `float_to_int` | wrong or unspecified | 2 | **yes**, exact float codecs |
| 25 | `silk build` and `silk test` ignore options that they do not know, and `-fbounds-checks` | `build_flags` | wrong, silent | 1 | no, `-O0` has the checks |
| 3 | No memory growth, allocator, lock or `memcpy` on freestanding wasm | `wasm_allocator`, `no_memory_grow`, `wasm_memcpy` | missing | 1 | no, `av_wasm` has its own heap |
| 4 | No `sin`, `pow`, `floor` on wasm | `wasm_math` | missing | 2 | **yes**, AAC and all transform codecs on wasm |
| 5 | LLVM gets no wasm features | `wasm_llvm_simd` | speed | 2 | no |
| 6 | Direct wasm keeps vectors in memory | `wasm_struct_vector` | speed | 4 | **yes**, SIMD in the default module |
| 7 | Vector operations for codecs | `vector_extreme`, `shift`, `simd_float_trap` | missing, speed | 4 | **yes**, most SIMD kernels |
| 8 | CPU target for one function | `dispatch` | missing | 4 | **yes**, one binary for all processors |
| 9 | Threads on wasm | `wasm_atomics` | missing | 4 | **yes**, parallel decoding in browsers |
| 10 | 128-bit division: slow on Direct, missing on Direct wasm | `u128_division` | speed, missing | 1 | no, `rescale` has a loop |
| 11 | Tests cannot run on wasm | `test_on_wasm`, `test_target_ignored` | tools | 1 | no, node runs whole files |
| 12 | Direct does not inline across modules, nor closures | `always_inline`, `closure_inline` | speed | 2 | no |
| 13 | Direct leaves pixel loops scalar | `pixel_loop` | speed | 4 | no, releases use LLVM |
| 14 | Owner of a `dyn` value, `dyn A + B`, generic implementations | `dyn_field`, `dyn_sync`, `generic_impl`, `default_methods`, `array_method` | language, bug | 1 | no |
| 15 | A function or generic named only in a `const fn` is not compiled | `const_fn_generic_address`, `const_fn_address` | bug | 2 | no, leave out `const` |
| 16 | Alignment and widths on fields and locals; one form is ignored silently | `aligned_ignored`, `field_attributes` | bug, language | 2 | no |
| 17 | `sin` at compile time; the address of one `const` in a `const` | `ctfe_sin`, `const_address` | language | 2 | no |
| 18 | Numbers as generic parameters, constants of a type | `const_generic`, `assoc_const` | language | 2 | no |
| 19 | Zeroed structs, split borrows, scratch arrays | `zeroed_struct`, `split_borrow`, `uninit_scratch` | library, borrow checker | 2 | no |
| 20 | Package commands | `package_test` | tools | 1 | no |
| 21 | Small gaps in the library | `round_even`, `expect_none` | library | 1 | no |
| 22 | Size of programs and small copies | `llvm_data_sections`, `wasm_dependency_exports`, `wasm_fill` | speed, size | 2 | no |
| 23 | Messages and profiles | `method_missing`, `zeroable_place`, `array_len` | tools | 1 | no |

**Order of work.** 25 comes first: it hides the checks that fuzzing relies on. Item 24, stale code at `-O3` behind a facade, is fixed since release 12510. 1 and 2 give wrong results, and 1 is a crash. 3, 4 and 5 are small and decide how good the wasm module is. Then 11, 14 and
20, which every person who ports a package meets. 6, 7 and 8 belong together and have to be ready when milestone 4 starts.

**Found while core was written, without a number yet.** Each has a reproducer with the name in `compiler-items/`, whose first comment says what is expected. `TODO(silk NAME)` marks the detour.

| Name | What happens | Kind | In the port |
| - | - | - | - |
| `wasm_stale_array` | Direct wasm at `-O3`: an array that starts as zeros has what an earlier call left on the stack | **wrong code** | `lsp.silk` of `av_dsp` does not read that element. The most urgent of these |
| `unused_module` | A module of a library of which a program uses nothing is not looked at, so `silk build` and `silk test` succeed with errors in it | tools | `tools/facades.py` compiles what each facade exports |
| `generic_import` | A generic method that uses a name without importing it compiles when its caller imports that name | wrong, silent | none |
| `const_fn_mut_slice` | A `const fn` cannot fill a table through a `&mut` slice | bug | `Vlc` is built when a codec opens |
| `match_function_arms` | Functions as arms of a `match` have two types when a parameter is a reference to an array | bug | `ripemd.silk` |
| `const_array_argument` | A `const` array is refused where a generic function takes an array by value | bug | `error_resilience.silk` uses `var` |
| `inline_private` | An `always_inline` function that calls a private one is not inlined from another module | speed | the range encoder has a `pub` helper |
| `mut_reload` | What is behind one `&mut` is loaded again after a store through another | speed | bit readers are copied to a local in hot loops |
| `array_element` | A generic method whose parameter is an array by value is refused: `Vec<[32]u8>.pushRepeated` | bug | `ffv1/src/header.silk` has a struct around the array |

## 25. `silk build` ignores options

`silk build -O3 -fbounds-checks` with an index behind the end of an array.

- **Expected:** the program stops, as with `silk -O3 -fbounds-checks -o p src/main.silk`, or the command refuses the option. **Actual:** exit code 0 and no message. `silk build --bogus`, `silk build -fnonsense` and
  `silk test --bogus` also succeed, while `silk --bogus` says "unknown option".
- **Likely place:** the options of project commands in `lang/build_request.silk`, near 317 and 422.
- **In the port:** fuzzing uses the default build, which is `-O0` and has the checks. An optimized program with checks would be faster to fuzz.

## 1. A zeroed `const` array of atomics is read-only memory

`const all: [4]AtomicU32 = {}` in a function, then `all[0].store(7, .Relaxed)` through a shared slice.

- **Expected:** exit 0. **Actual:** segmentation fault on Direct and LLVM, at `-O0` and `-O3`. With `var`, with a list of `AtomicU32.new(0)`, or for a
  single `const` atomic it works.
- **Likely place:** `lang/lower_data.silk` near 899: a literal is read-only when its type is `const` and it has no pointers. A type that can
  change through a shared reference must not count.
- **In the port:** `packages/native/src/threads.silk`, in a test. Frame and slice threads will use such arrays all the time.

## 2. Float to integer depends on the backend

3e9, NaN and -3e9 to `i32`, and 300 and -5 to `u8`. Each bit of the exit code is a case that saturated, with 0 for NaN.

- **Expected:** one rule everywhere, best the one that Direct has on x86-64. **Actual:** Direct 31, which is all five; LLVM 4. On wasm, Direct 7 and LLVM 20 *.
  LLVM gets a plain `fptosi`, whose result is undefined when the value does not fit.
- **Likely place:** `backend/ssa_llvm.silk:583` and `:1905`: `llvm.fptosi.sat` and `llvm.fptoui.sat`; `backend/wasm_body.silk:2886` for targets below 32 bits.
- **In the port:** `av_resample` compares before it converts. Decoders for float samples clip at this place in their inner loops.

## 3. Memory on freestanding wasm

- `SystemAllocator` needs `malloc`. The backends have `Operation.WasmMemoryGrow` and the atomic wait, but no Silk code reaches them.
- `@memcpy` with a length that is not constant needs `memcpy`. `import std.wasm.memory` in the entry helps, and the message does not say so.
- `Mutex` and everything that imports `std.os` do not compile, so a package that uses a lock cannot be part of a module *.
- **Expected:** `@wasmMemoryGrow` and `@wasmMemorySize`, a `WasmAllocator` in `std.mem`, and locks that are never contended without shared memory.
- **In the port:** `packages/wasm/src/heap.silk` is an allocator over an imported function. It goes away.

## 4. No `sin`, `pow`, `floor` on wasm

`stdlib/math/native.silk` declares the functions of the C library. On Direct none of the three links; on LLVM `floor` does, `sin` and `pow` do not.

- **Expected:** a library in Silk for all targets. Tables that programs compute at start would then also be equal on all targets.
- **Until then** a codec brings its tables as constants from a script. The transform package would need its own `sin`.

## 5. LLVM gets no wasm features

- **Expected:** `v128.load` and `memory.fill` with `-msimd128`. **Actual:** no SIMD opcode in the module, and a loop over bytes. The flag is accepted.
- **Likely place:** `resolveX86Features` in `lang/driver.silk` returns 0 for wasm; `formatFeatures` in `backend/x86_frame/types.silk`. **Tried:** passing
  bulk memory, sign extension, saturating conversion and SIMD gave 1.6 to 3.1 times the speed on plain kernels *. The features must also be in the
  key of the object cache.
- **In the port:** Direct makes the released wasm module until this is done. Afterwards measure both and choose again.

## 6. Direct wasm keeps vectors in memory

A vector in a struct, by value or through `std.simd.Vector`, goes through memory in halves of 8 bytes.

- **Likely place:** `backend/ssa_pipeline.silk` near 873 computes `vectorSlots` for x86 only. **Tried:** with wasm added, 8-bit motion compensation went from 129
  to 7.3 ns for each pixel and all ten kernels stayed exact *. AArch64 has the same limit for integers; that was only compiled, not run *.

## 7. Vector operations for codecs

`@simd` has 25 operations: arithmetic, logic, shifts, widening, truncation. Codecs also need, in this order: interleave and de-interleave, saturating pack,
multiply-add of pairs, high multiply, saturating add and subtract, average, absolute differences and their sum, fixed and variable shuffle, compare with select,
and float arithmetic with conversion. Most exist in the backends and are not exposed. With them, kernels ran 1.9 to 4.4 times as fast as plain loops on native LLVM
and 2.7 to 5.7 times on LLVM wasm *.

- `vector_extreme`: `[8]i16` minimum is 46 instructions on Direct and 8 on LLVM, though SSE2 has `pminsw`. `emitVectorExtreme` in `backend/x86_emit/vector.silk`. This is the
  smallest change with the largest effect: every pixel kernel clips `i16`.
- `shift`: a constant array as the count of a shift is 73 instructions on Direct and 6 for a splat.
- `simd_float_trap`: `@simd` with a shape that it does not support compiles and then stops with an illegal instruction. It should be an error.
- Each operation needs a scalar form for `-mno-simd128`, and the same result for NaN and saturation on all targets.

## 8. CPU target for one function

`[[gnu::target("avx2")]]` is accepted and has no effect. `SsaFunction.setFeatures` and both x86 backends can do it; the attribute does not get there. `isAlwaysInline` takes
that road already. **Tried** with a stand-in for the attribute: 0.84 ns for each pixel against 0.25 to 0.31 with AVX2 *.

## 9. Threads on wasm

`@atomicFetchAdd` compiles to a load, an add and a store. `-pthread` is refused by Direct and gives an unshared memory on LLVM *. `driver/wasm_link.silk` has code for shared memory.
Needed: flags, atomic opcodes, and wait and notify in `std.sync`. Until then `Env` gets the `Sequential` executor on wasm.

## 10. 128-bit division

Three runs: 217 to 221 ns on Direct, 0.84 to 0.87 ns on LLVM. Direct for wasm refuses it.

- **Likely place:** `buildUdivmod` in `backend/x86_helpers.silk` is a loop of 128 steps; use `div` when the divisor fits 64 bits. `backend/wasm_body.silk:2314`.
- **In the port:** `rescale` in `av_core` has the loop of FFmpeg for large values and a short way for small ones.

## 11. Tests cannot run on wasm

`silk test FILE --target wasm32-unknown-unknown` runs on the host. A build with `--test` for wasm is refused by Direct and stops in `std.os` on LLVM. So a vector kernel for wasm
can only be tested through whole files, which `apps/web/test.mjs` does. Likely place: `lang/driver.silk` near 6088, `lang/options.silk`, `stdlib/testing`.

## 12. Inlining on Direct

An `always_inline` function of another module that reads a constant table stays a call; LLVM inlines it. The reason seems to be that the record of a module carries no data
(`backend/wasm_inline.silk`). Bit readers are such functions: 1.4 to 1.9 times the instructions of LLVM or C *. A closure that is passed to an `always_inline` function stays
a call through a register for each pixel.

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
- `array_method`: calling a method of an interface on a field `[4]u8` through `&T` says "invalid operands to arithmetic or bitwise operator". Through `&mut T` it works.

## 15. A generic named only in a `const fn`

`const fn dspOf<D>() -> Dsp { return { .add = add<D> } }` fails to link on both backends, because nothing asks for the instance `add<D>`. Likely place: `lang/static_eval.silk`
and `compile_unit/mono.silk`. It is the natural form of a table of kernels for each bit depth.

`const_fn_address`: the same without a generic. A `const fn` that builds the description of a component names its `open`, a constant calls it, and the link fails with "undefined symbol". It works when the constant names the
function itself, as an argument of the `const fn`.

## 16. Alignment and widths

`[[gnu::aligned(64)]]` before `struct` does nothing and says nothing; after `struct` it works. The program returns 65 where 128 is right. Silk has no form for a bit field, an aligned
field or an aligned local. FFmpeg has 774 aligned declarations *. Likely place: `parseSilkStructFieldDecl` in `lang/parser/typespec.silk:1454`.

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

- `round_even`: no `rint`. `av_resample` has a function for it; it is one instruction on every target.
- `expect_none`: `expectNone` does not compile for an option of a mutable slice (`stdlib/testing/diff.silk:243`).
- `std.fs` has no file for random reads and writes. `packages/native/src/file.silk` declares the functions of C.
- `Option` and `Result` have no `isSome`, `isNone` or `expect`; `try` does not convert errors; no once-cell; no signed atomics; `break` takes no label.
- `CpuFeatures.detect()` needs a recent glibc, and `stdlib/simd/README.md` says that there are no vector operations.

## 22. Size of programs and small copies

- `llvm_data_sections`: a native program from LLVM keeps constants that nothing uses. It costs size, once programs link few of many packages.
- `wasm_dependency_exports`: only the entry can export, so `apps/web/src/main.silk` has all exported functions.
- `wasm_fill`: clearing 128 bytes is a call on Direct wasm: 23.3 ns against 2.7 ns with plain stores *.

## 23. Messages and profiles

- `method_missing`: an unknown method gives "use of undeclared identifier" without a name. People and tools work from these messages, so this one is worth doing early.
- `zeroable_place`: `[[zeroable]]` after `struct` is ignored without a word. `array_len`: `ARRAY.len` is refused with a message about operands, `ARRAY[..].len` works.
- Private functions have hashes for names in profiles, and Valgrind 3 does not load the symbols of these programs *.
