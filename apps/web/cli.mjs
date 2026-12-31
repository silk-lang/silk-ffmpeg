// node cli.mjs MODULE ARGUMENT...
// The command line of the module with the files of this computer, so that tools/oracle/run_cases.py can test the wasm build as well.
import { closeSync, openSync, readFileSync, readSync, statSync, writeFileSync, writeSync } from 'node:fs'
import { fromBytes, Module } from './av.mjs'

const [module, ...given] = process.argv.slice(2)
// `-/name FILE`: the value of the option is what the file has.
const args = given.map((a, i) => a.startsWith('-/') ? '-' + a.slice(2) : given[i - 1]?.startsWith('-/') ? readFileSync(a, 'utf8') : a)
const m = await Module.load(new WebAssembly.Module(readFileSync(module)))
const read = (path) => { try { return fromBytes(new Uint8Array(readFileSync(path === '-' ? 0 : path))) } catch { return undefined } }

/** A file on the disk that the module writes. What comes in small pieces waits in a buffer. */
class Output {
  #path; #file; #buffer = new Uint8Array(1 << 18); #waiting = 0
  size = 0
  constructor(path) { this.#path = path; this.#file = openSync(path, 'w+') }
  #put(b, at) { for (let n = 0; n < b.length;) n += writeSync(this.#file, b, n, b.length - n, at + n) }
  #flush() { this.#put(this.#buffer.subarray(0, this.#waiting), this.size - this.#waiting); this.#waiting = 0 }
  write(b) {
    if (this.#waiting + b.length > this.#buffer.length) this.#flush()
    if (b.length > this.#buffer.length) this.#put(b, this.size)
    else { this.#buffer.set(b, this.#waiting); this.#waiting += b.length }
    this.size += b.length
  }
  rewrite(at, b) { this.#flush(); this.#put(b, at) }
  // Also after the end: a list that is written again is read first.
  read(at, n) {
    const isClosed = this.#file === undefined
    if (isClosed) this.#file = openSync(this.#path, 'r')
    else this.#flush()
    const b = new Uint8Array(Math.max(0, Math.min(n, this.size - at)))
    const got = readSync(this.#file, b, 0, b.length, at)
    if (isClosed) this.close()
    return b.subarray(0, got)
  }
  close() {
    if (this.#file === undefined) return
    this.#flush()
    closeSync(this.#file); this.#file = undefined
  }
}
// A pipe or a device has no positions, so what it gets stays in memory until the end.
const create = (path) => (statSync(path, { throwIfNoEntry: false })?.isFile() ?? true ? new Output(path) : undefined)

const inputs = {}
args.forEach((a, i) => { const file = a === '-i' && read(args[i + 1]); if (file) inputs[args[i + 1]] = file })
const { code, log, files } = await m.run(args, inputs, read, create)
for (const [path, bytes] of Object.entries(files)) path === '-' ? writeSync(1, bytes) : writeFileSync(path, bytes)
if (log.length) console.error('ffmpeg: ' + log.join(': '))
process.exitCode = code
