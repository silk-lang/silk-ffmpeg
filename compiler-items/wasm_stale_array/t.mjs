import { execFileSync } from 'node:child_process'
import { readFileSync, rmSync } from 'node:fs'
process.chdir(import.meta.dirname)
execFileSync('silk', ['--backend=direct', '--target', 'wasm32-unknown-unknown', '-O3', '--no-cache', '-o', 'p.wasm', 'main.silk'])
const { run } = (await WebAssembly.instantiate(readFileSync('p.wasm'))).instance.exports
rmSync('p.wasm')
const before = run(0)
run(1)
console.log('q[0] is', before, 'before and', run(0), 'after the other function')
