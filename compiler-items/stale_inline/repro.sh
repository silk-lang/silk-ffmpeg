#!/bin/sh
# Expected: 1, then 2 after the edit of x.silk. Actual at -O3: 1 and 1, from then on in every directory with the same cache.
# `main` took in the body of `f` through the `pub import` of `lib`, and its key does not know that body.
cd "$(dirname "$0")" || exit 1
d=$(mktemp -d); trap 'rm -rf "$d"' EXIT
cp main.silk lib.silk "$d"
for backend in direct llvm; do
  for level in O2 O3; do
    got=
    for n in 1 2; do
      echo "pub fn f(n: u32) -> i32 { return n > 100 ? 7 : $n }" > "$d/x.silk"
      silk --backend=$backend -$level --cache-dir "$d/$backend$level" -o "$d/p" "$d/main.silk"
      "$d/p"; got="$got $?"
    done
    echo "$backend -$level:$got"
  done
done
