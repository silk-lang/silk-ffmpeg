// node browser_test.mjs [CHROME]
// The package in a real browser on files of FATE: the module's decoder, WebCodecs, and WebCodecs that stops in the middle give the same pictures at the same times, and the
// same sound but for the rounding of floats, and the noise that SBR adds, which starts again with a new decoder. The two decoders share no code, so a mistake in the times, the order, the planes or the change between them shows. After a
// seek the first picture is one of those. node has no WebCodecs. Needs `mp4.wasm`, from `silk build` here, and the samples of FATE, from tools/oracle/fetch_samples.py.
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { inBrowser } from '../web/browser.mjs'

// B-frames with sound, pictures of unequal length with a cut at the start, and HE-AAC v2 whose first 2808 samples are no sound, in 3 packets.
const files = ['mov/vfr-7-12-1-sequence.mp4', 'h264/thezerotheorem-cut.mp4', 'audiomatch/tones_nero_16000_stereo_aac_he2.m4a']
const samples = `${process.env.SILK_FFMPEG_CACHE ?? `${homedir()}/.cache/silk-ffmpeg`}/fate-suite/`
const lacks = [...files.map((f) => samples + f), new URL('mp4.wasm', import.meta.url).pathname].filter((f) => !existsSync(f))
if (lacks.length) {
  console.log(`missing: ${lacks.join(', ')}\nRun silk build in apps/npm, and tools/oracle/fetch_samples.py as docs/TESTING.md says.`)
  process.exit(1)
}

const page = `<script type=module>
  import { open } from '/apps/npm/index.js'
  const hash = async (b) => [...new Uint8Array(await crypto.subtle.digest('SHA-1', b))].join()
  const read = async (m) => {
    const pictures = [], sounds = []
    for await (const f of m) {
      if (f.kind === 'sound') { sounds.push([f.time.toFixed(5), f.samples, f.channels.map((c) => c.slice())]); continue }
      const { format, planes } = await f.read(), rows = []
      for (const p of planes) for (let y = 0; y < p.rows; y++) rows.push(p.data.slice(y * p.stride, y * p.stride + p.rowSize))
      pictures.push([f.time.toFixed(5), f.width, f.height, format, await hash(await new Blob(rows).arrayBuffer())].join(' '))
      f.close()
    }
    return { pictures, sounds }
  }
  const compare = (a, b, most) => {
    if (a.pictures.join('|') !== b.pictures.join('|')) return 'other pictures'
    if (a.sounds.map((s) => s[0] + ' ' + s[1]).join('|') !== b.sounds.map((s) => s[0] + ' ' + s[1]).join('|')) return 'other times of sound'
    const far = a.sounds.some((s, i) => s[2].some((c, k) => c.some((x, n) => !(Math.abs(x - b.sounds[i][2][k][n]) < most))))
    return far ? 'other sound' : 'same'
  }
  const lines = [navigator.userAgent]
  try {
    for (const f of ${JSON.stringify(files)}) {
      const m = await open('/fate/' + f, { decoder: 'own' }), own = await read(m)
      const at = m.start + (m.duration ?? 0) / 2, line = [f, own.pictures.length + ' pictures', own.sounds.length + ' pieces of sound']
      await m.seek(at)
      if (m.picture) {
        const p = await m.nextPicture(), wanted = own.pictures.findLast((x) => parseFloat(x) <= at + 1e-5).split(' ')[0]
        line.push('seek ' + (p.time.toFixed(5) === wanted ? 'same' : p.time + ' for ' + wanted))
        p.close()
      }
      await m.close()
      const browser = await open('/fate/' + f, { decoder: 'webcodecs' })
      line.push('WebCodecs ' + compare(own, await read(browser), 1e-4))
      await browser.close()
      // Without a worker the decoders are in reach of this page.
      const kept = [VideoDecoder, AudioDecoder].map((c) => [c.prototype, c.prototype.decode])
      for (const [c, decode] of kept) { let n = 0; c.decode = function (x) { if (++n > 9) throw new DOMException('stopped by the test', 'EncodingError'); return decode.call(this, x) } }
      const both = await open('/fate/' + f, { worker: false })
      line.push('stopped ' + compare(own, await read(both), 1e-3) + ', then ' + [both.picture, both.sound].filter(Boolean).map((t) => t.decoder).join())
      await both.close()
      for (const [c, decode] of kept) c.decode = decode
      lines.push(line.join(', '))
    }
    lines.push('done')
  } catch (e) { lines.push(e.stack) }
  await fetch('/done', { method: 'POST', body: lines.join('\\n') })
</script>`

inBrowser(process.argv[2], { '/': ['text/html', page] }, (text) => /\ndone$/.test(text) && !/other|for \d|then .*webcodecs/.test(text), { '/fate/': samples })
