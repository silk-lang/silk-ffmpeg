// node [--experimental-wasm-jspi] test.mjs [out/av.wasm ...]
// The modules on tests/samples through av.mjs: the command line, writing a file, and the player. It is not in Silk because the JavaScript
// host and the imports are what it tests. `apps/player/out/player.wasm` has only the player, with only the parts of the drivers that it needs. With JSPI every sample is also read from a source that answers later.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fromBlob, fromBytes, MediaError, Module } from './av.mjs'

const samples = new URL('../../tests/samples/', import.meta.url)
const file = (name) => new Uint8Array(readFileSync(new URL(name, samples)))
const text = (name) => new TextDecoder().decode(file(name))
const index = text('index').trim().split('\n').map((l) => l.split(' '))
const modes = [['bytes', false, fromBytes], ...(WebAssembly.Suspending ? [['JSPI', true, (b) => fromBlob(new Blob([b]))]] : [])]

for (const path of process.argv.length > 2 ? process.argv.slice(2) : [new URL('out/av.wasm', import.meta.url).pathname]) {
  const module = new WebAssembly.Module(readFileSync(path))
  const hasCommands = WebAssembly.Module.exports(module).some((e) => e.name === 'av_command')
  for (const [mode, async, source] of modes) {
    const m = await Module.load(module, { async })
    if (hasCommands) {
      for (const [name, decoded, copied] of index) {
        const files = { in: source(file(name + '.wav')) }
        for (const [options, code, wanted] of [[[], decoded, name + '.decoded'], [['-c', 'copy'], copied, name + '.copied']]) {
          const r = await m.run(['-i', 'in', ...options, '-bitexact', '-f', 'framecrc', '-'], files)
          assert.equal(r.code, Number(code), `${name}: ${r.log}`)
          assert.equal(r.text, text(wanted), name)
        }
      }
      // A written file has its sizes, and reads back the same.
      const { files } = await m.run(['-i', 'in', 'out.wav'], { in: source(file('s16_stereo.wav')) })
      const again = await m.run(['-i', 'in', '-bitexact', '-f', 'framecrc', '-'], { in: source(files['out.wav'].slice()) })
      assert.equal(again.text, text('s16_stereo.decoded'))
      // A filter and an output that both write to the standard output.
      const both = await m.run(['-i', 'in', '-af', 'ametadata=add:key=a:value=b,ametadata=print:file=-', '-bitexact', '-f', 'framecrc', '-'], { in: source(file('s16_stereo.wav')) })
      assert.ok(both.text.includes('\na=b\n') && both.text.includes(text('s16_stereo.decoded')), both.text)
    }
    // The player, and a seek into the middle: 600 frames of stereo at 2 kHz.
    const bytes = file('s16_stereo.wav'), raw = new DataView(bytes.buffer, 44)
    const player = await m.open(source(bytes))
    const heard = async () => { const all = []; for await (const f of player) for (let i = 0; i < f.samples; i++) all.push(f.channels[0][i], f.channels[1][i]); return all }
    const wanted = Array.from({ length: 1200 }, (_, i) => raw.getInt16(i * 2, true) / 32768)
    assert.deepEqual(await heard(), wanted)
    await player.seek(0.1)
    assert.equal((await player.next()).time, 0.1)
    await player.seek(0.1)
    assert.deepEqual(await heard(), wanted.slice(400))
    player.close()
    await assert.rejects(m.open(source(new Uint8Array(100))), MediaError)
    console.log(`${path} (${mode}): ${hasCommands ? `${index.length} samples decoded and copied, written, ` : ''}played and sought; ${m.memoryBytes >> 10} KiB of memory`)
  }
}
