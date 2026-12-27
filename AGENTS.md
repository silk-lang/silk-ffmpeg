# Rules for work on this repository

For people and programs. [docs/PORTING.md](docs/PORTING.md) has the forms, [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) the reasons.

## Before you start

- Take a package from [docs/PACKAGES.md](docs/PACKAGES.md) that has no code (`python3 -I tools/scaffold/scaffold.py --status` lists those that have), in the order of
  [docs/ROADMAP.md](docs/ROADMAP.md). Work on a branch `port/NAME_OF_PACKAGE` and push it at once: a package with such a branch is taken.
- **Legacy comes last, also inside of a package.** `docs/inventory/components.tsv` has the tier of each component. Leave those of tier 4 out until the end, even when
  they are in the same C file as something that you port.
- Read the C source of FFmpeg **9.1**, not another version and not from memory.

## Rules

1. **Stay inside your package.** All packages, their dependencies and the lists exist already. A change to `packages/core` or to an interface is a change of its own, merged first.
   No file outside of your package should change, but for a new reproducer (rule 8) and a script of its own in `tools/tables`.
2. **No fake components.** `components()` lists a codec, format or filter only when its test cases pass. What is not ported is an error that says so, never silence, zeros or a
   made-up answer. Options that are not supported are errors too.
3. **Exact means equal.** Output is compared with FFmpeg 9.1 in plain C. Never change a reference, a tolerance or a sample to make a test pass. A difference that must stay is
   written down with its reason in the comment at the top of the package's `src/lib.silk`.
4. **Port first, improve later.** Keep the order of checks and of output. Scalar code comes first and stays as the reference for vector code.
5. **Input is hostile.** Check sizes, positions and counts where they come from the file. Fuzz the default build before a component is listed: it is `-O0`, which checks
   bounds. `silk build -fbounds-checks` does nothing yet, and optimized builds have no checks ([docs/TESTING.md](docs/TESTING.md#fuzzing)).
6. **No global state, no threads, no files, no printing** in anything but `packages/native`, `packages/wasm`, `packages/tool` and `apps`. Everything else also builds for WebAssembly.
7. **Licences.** Copy the notice of each C file. A file under the GPL goes below `packages/gpl`. Nothing else may depend on that. Do not translate `tests/checkasm`, which is GPL.
8. **Problems of Silk are fixed in Silk.** If the compiler or library is wrong, slow or lacks something: make a small program in `compiler-items/NAME/`, whose first
   comment says what is expected and what happens, run it with `sh compiler-items/run.sh NAME`, and mark the detour in the port with `TODO(silk NAME)`. An item in
   [docs/COMPILER.md](docs/COMPILER.md) and its number come later, in a change that collects several.
9. **Say only what ran.** Text and commit messages give results that somebody produced, with the command. Everything else is called unverified.
10. **Optimized builds need `--no-cache`** until item 24 of [docs/COMPILER.md](docs/COMPILER.md) is fixed. Without it `-O3` can keep code from before an edit.
11. **Generated files** are changed by their generator: `silk.work.toml`, `docs/PACKAGES.md`, `packages/all_*`, the package list of `tests/conformance` and stubs by `tools/scaffold/scaffold.py`, tables by `tools/tables`,
    `tests/samples` by `tools/reference/samples.py`, `tests/fate/cases.json` by `tools/oracle/gen.sh`.

## Before a merge

```sh
silk fmt --check .
python3 -I tools/scaffold/scaffold.py --check
python3 -I tools/notice.py --check PATH/TO/ffmpeg-9.1      # the copyright lines of the C files
silk build -j 2
silk test -j 2
sh tools/oracle/run.sh                                   # the cases of FATE for what is ported
sh tools/oracle/run.sh --wasm apps/web/out/av.wasm       # the same in WebAssembly
```

## Tests

A test has a price for everybody. Add one only when you can say what it promises, which mistake would make it fail, and that nothing else finds that mistake. Prefer a case of FATE
to a new test, and one comparison over a whole range to ten examples. No clocks, no network, no random seeds that change.
