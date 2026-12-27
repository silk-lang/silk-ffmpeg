// node cli.mjs MODULE ARGUMENT...
// The command line of the module with the files of this computer, so that tools/oracle/run_cases.py can test the wasm build as well.
import { readFileSync, writeFileSync, writeSync } from 'node:fs'
import { fromBytes, Module } from './av.mjs'

const [module, ...given] = process.argv.slice(2)
// `-/name FILE`: the value of the option is what the file has.
const args = given.map((a, i) => a.startsWith('-/') ? '-' + a.slice(2) : given[i - 1]?.startsWith('-/') ? readFileSync(a, 'utf8') : a)
const m = await Module.load(new WebAssembly.Module(readFileSync(module)))
const inputs = {}
args.forEach((a, i) => { if (a === '-i') try { inputs[args[i + 1]] = fromBytes(new Uint8Array(readFileSync(args[i + 1] === '-' ? 0 : args[i + 1]))) } catch {} })
const { code, log, files } = await m.run(args, inputs)
for (const [path, bytes] of Object.entries(files)) path === '-' ? writeSync(1, bytes) : writeFileSync(path, bytes)
if (log.length) console.error('ffmpeg: ' + log.join(': '))
process.exitCode = code
