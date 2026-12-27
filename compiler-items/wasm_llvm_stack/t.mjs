import { execFileSync } from 'node:child_process'
import { readFileSync, rmSync } from 'node:fs'
process.chdir(import.meta.dirname)
for (const backend of ['direct', 'llvm']) {
  execFileSync('silk', [`--backend=${backend}`, '--target', 'wasm32-unknown-unknown', '-O3', '--no-cache', '-o', 'p.wasm', 'main.silk'])
  let end
  try { end = (await WebAssembly.instantiate(readFileSync('p.wasm'))).instance.exports.check(7) } catch (e) { end = e.message }
  console.log(backend, end)
}
for (const f of ['p.wasm', 'p.wasm.units']) rmSync(f, { force: true, recursive: true })
