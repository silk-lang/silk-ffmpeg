#!/bin/sh
# run.sh [NAME...]: runs each reproducer and prints what it does now: the exit status of the program on both backends, or the first
# message. docs/COMPILER.md says what each one should do. NODE is optional.
cd "$(dirname "$0")" || exit 1
out=$(mktemp -d); trap 'rm -rf "$out"; find . -name .silk-cache -prune -exec rm -r {} +' EXIT
first() { grep -v retrying | head -1 | sed "s#$PWD/##; s#$out/##; s#[^ ]*/stdlib/#stdlib/#" | cut -c1-150; }
say() { printf '%-26s %-14s %s\n' "$1" "$2" "$3"; }
native() { # name, options
  for b in direct llvm; do
    m=$(silk --backend=$b -O3 --no-cache $2 -o "$out/p" "$1/main.silk" 2>&1 | first)
    if [ -z "$m" ]; then (timeout 20 "$out/p" >/dev/null 2>&1) 2>/dev/null; m="exit $?"; fi
    say "$1" $b "$m"
  done
}
wasm() { # name, file, options
  for b in direct llvm; do
    rm -f "$out/p.wasm"
    m=$(silk --backend=$b --target wasm32-unknown-unknown -O3 --no-cache $3 -o "$out/p.wasm" "$1/$2" 2>&1 | first)
    if [ -z "$m" ]; then m="$(wc -c < "$out/p.wasm") bytes, 0xFD (SIMD) $(LC_ALL=C tr -dc '\375' < "$out/p.wasm" | wc -c) times"; fi
    say "$1" "wasm $b" "${2%.silk}: $m"
  done
}
for name in ${@:-$(ls -d */)}; do
  name=${name%/}
  case $name in
    wasm_stale_array) say $name "wasm direct" "$("${NODE:-node}" $name/t.mjs 2>&1 | first)" ;;
    wasm_llvm_stack) "${NODE:-node}" $name/t.mjs 2>&1 | while read -r b m; do say $name "wasm $b" "$m"; done ;;
    wasm_names) for b in direct llvm; do
        silk --backend=$b --target wasm32-unknown-unknown -O3 --no-cache -o "$out/p.wasm" $name/main.silk
        say $name "wasm $b" "$(LC_ALL=C grep -ac readable "$out/p.wasm") names"; done ;;
    test_on_wasm) sh $name/repro.sh 2>&1 | grep -v '^$' | head -4 | cut -c1-150 | sed "s/^/$name  /" ;;
    *wasm*) wasm $name main.silk ;;
    package_test) say $name test "$(cd $name/two && silk test src/lib.silk 2>&1 | first)" ;;
    unused_module) say $name build "$(cd $name && silk build 2>&1 >/dev/null | first)" ;;
    dispatch) for b in direct llvm; do silk --backend=$b -O3 --no-cache -o "$out/p" $name/main.silk 2>&1 | first
      say $name $b "$(objdump -d "$out/p" | grep -c ymm) instructions with ymm"; done ;;
    duplicate_drops) silk --backend=direct -O3 --no-cache -o "$out/p" $name/main.silk; say $name direct "$(nm "$out/p" | grep -c drop__Pair) copies" ;;
    inline_private) for b in direct llvm; do
        silk --backend=$b -O3 --no-cache -o "$out/p" $name/main.silk; say $name $b "$(objdump -d "$out/p" | grep -c 'call.*put') calls that should be inlined"; done ;;
    inline_instance) for b in direct llvm; do
        silk --backend=$b -O3 --no-cache -o "$out/p" $name/main.silk; say $name $b "$(objdump -d "$out/p" | grep -c 'call.*distance') calls that should be inlined"; done ;;
    llvm_data_sections|pixel_loop)
      for b in direct llvm; do
        case $name in
          llvm_data_sections) silk --backend=$b -O3 --no-cache -o "$out/p" $name/main.silk; say $name $b "$(nm "$out/p" | grep -c unused) symbols named unused" ;;
          pixel_loop) silk --backend=$b -O3 --no-cache -c -o "$out/p.o" $name/main.silk; say $name $b "$(objdump -d "$out/p.o" | grep -c xmm) vector instructions" ;;
        esac
      done ;;
    *) native $name ;;
  esac
done
