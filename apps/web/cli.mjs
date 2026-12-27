// node cli.mjs MODULE ARGUMENT...
// The command line of the module with the files of this computer, so that tools/oracle/run_cases.py can test the wasm build as well.
import { readFileSync, writeFileSync, writeSync } from 'node:fs'
import { fromBytes, Module } from './av.mjs'

const [module, ...given] = process.argv.slice(2)
// `-/name FILE`: the value of the option is what the file has.
const args = given.map((a, i) => a.startsWith('-/') ? '-' + a.slice(2) : given[i - 1]?.startsWith('-/') ? readFileSync(a, 'utf8') : a)
const m = await Module.load(new WebAssembly.Module(readFileSync(module)))
const read = (path) => { try { return fromBytes(new Uint8Array(readFileSync(path === '-' ? 0 : path))) } catch { return undefined } }
const inputs = {}
args.forEach((a, i) => { const file = a === '-i' && read(args[i + 1]); if (file) inputs[args[i + 1]] = file })
const { code, log, files } = await m.run(args, inputs, read)
for (const [path, bytes] of Object.entries(files)) path === '-' ? writeSync(1, bytes) : writeFileSync(path, bytes)
if (log.length) console.error('ffmpeg: ' + log.join(': '))
process.exitCode = code
