// node cli.mjs MODULE ARGUMENT...
// The command line of the module with the files of this computer, so that tools/oracle/run_cases.py can test the wasm build as well.
import { readFileSync, writeFileSync, writeSync } from 'node:fs'
import { fromBytes, Module } from './av.mjs'

const [module, ...args] = process.argv.slice(2)
const m = await Module.load(new WebAssembly.Module(readFileSync(module)))
const inputs = {}
args.forEach((a, i) => { if (a === '-i') try { inputs[args[i + 1]] = fromBytes(new Uint8Array(readFileSync(args[i + 1] === '-' ? 0 : args[i + 1]))) } catch {} })
const { code, log, files } = await m.run(args, inputs)
for (const [path, bytes] of Object.entries(files)) path === '-' ? writeSync(1, bytes) : writeFileSync(path, bytes)
if (log.length) console.error('ffmpeg: ' + log.join(': '))
process.exitCode = code
