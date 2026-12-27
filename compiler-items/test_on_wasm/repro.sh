#!/bin/sh
# Expected: a wasm module exporting testCount and runTest, on both backends.
cd "$(dirname "$0")"; d=$(mktemp -d)
echo "== direct"; silk --test --root . --backend=direct --target wasm32-unknown-unknown --test-runner runner.silk -O1 -o "$d/t.wasm" t.silk
echo "== llvm";   silk --test --root . --backend=llvm --target wasm32-unknown-unknown --test-runner runner.silk -O1 -c --out-dir "$d" ${STDLIB:+--stdlib "$STDLIB"} t.silk
ls "$d"; rm -rf "$d"
