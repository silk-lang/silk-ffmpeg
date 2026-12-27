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
    wasm_math) for f in sin pow floor; do wasm $name $f.silk; done ;;
    wasm_llvm_simd) wasm $name main.silk -msimd128 ;;
    wasm_stale_array) say $name "wasm direct" "$("${NODE:-node}" $name/t.mjs 2>&1 | first)" ;;
    wasm_*|no_memory_grow) wasm $name main.silk ;;
    test_on_wasm) sh $name/repro.sh 2>&1 | grep -v '^$' | head -4 | cut -c1-150 | sed "s/^/$name  /" ;;
    test_target_ignored) say $name direct "$(cd $name && silk test --root . --backend=direct --target wasm32-unknown-unknown t.silk 2>&1 | tail -1)" ;;
    build_flags) for o in "-O0" "-O3 -fbounds-checks" "--bogus"; do
        rm -rf $name/.silk-cache; m=$(cd $name && silk build $o 2>&1 >/dev/null | grep -i 'error\|unknown' | first)
        if [ -z "$m" ]; then ($name/.silk-cache/out/build_flags >/dev/null 2>&1) 2>/dev/null; m="exit $?"; fi; say $name build "$o: $m"; done ;;
    package_test) say $name test "$(cd $name/two && silk test src/lib.silk 2>&1 | first)" ;;
    unused_module) say $name build "$(cd $name && silk build 2>&1 >/dev/null | first)" ;;
    expect_none) say $name test "$(silk test $name/main.silk 2>&1 | first)" ;;
    dispatch) for b in direct llvm; do silk --backend=$b -O3 --no-cache -o "$out/p" $name/main.silk 2>&1 | first
      say $name $b "$(objdump -d "$out/p" | grep -c ymm) instructions with ymm"; done ;;
    u128_division) wasm $name w.silk; for b in direct llvm; do
        silk --backend=$b -O3 --no-cache -o "$out/p" $name/main.silk; t=$(date +%s%N); "$out/p"
        say $name $b "$(( ($(date +%s%N) - t) / 5000 )) ps for each division"; done ;;
    always_inline|closure_inline|vector_extreme|pixel_loop|shift|llvm_data_sections)
      for b in direct llvm; do
        silk --backend=$b -O3 --no-cache -c -o "$out/p.o" $name/main.silk 2>&1 | first
        case $name in
          llvm_data_sections) silk --backend=$b -O3 --no-cache -o "$out/p" $name/main.silk; say $name $b "$(nm "$out/p" | grep -c unused) symbols named unused" ;;
          always_inline|closure_inline) silk --backend=$b -O3 --no-cache -o "$out/p" $name/main.silk; say $name $b "$(objdump -d "$out/p" | grep -c 'call.*reader__code\|call.*\*%') calls that should be inlined" ;;
          pixel_loop) say $name $b "$(objdump -d "$out/p.o" | grep -c xmm) vector instructions" ;;
          *) say $name $b "instructions: $(objdump -d "$out/p.o" | awk '/>:$/ { if (n) printf "%s %d, ", f, n; f = $2; n = 0 } /^ / { n++ } END { print f, n }' | tr -d '<>:' | cut -c1-110)" ;;
        esac
      done ;;
    *) native $name ;;
  esac
done
