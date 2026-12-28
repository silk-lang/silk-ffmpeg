// node browser_test.mjs [CHROME]
// av.mjs in a real browser, with ranges of a URL: in a worker with requests that block, and in the page with JSPI. node has neither.
import { inBrowser } from './browser.mjs'

const check = `
  export const check = async (av, source, async) => {
    const module = await WebAssembly.compileStreaming(fetch('/apps/web/out/av.wasm'))
    const m = await av.Module.load(module, { async })
    let same = 0
    const names = ['s24_5.1_ext', 'rf64', 'rate_high', 'id3']
    for (const name of names) {
      const r = await m.run(['-i', 'in', '-bitexact', '-f', 'framecrc', '-'], { in: await source('/tests/samples/' + name + '.wav') })
      same += r.text === await (await fetch('/tests/samples/' + name + '.decoded')).text()
    }
    return same + ' of ' + names.length + ' the same'
  }`
const worker = `
  import * as av from '/apps/web/av.mjs'
  import { check } from '/check.mjs'
  try { postMessage('worker: ' + await check(av, av.fromUrlSync, false)) } catch (e) { postMessage('worker: ' + e.stack) }`
const page = `<script type=module>
  import * as av from '/apps/web/av.mjs'
  import { check } from '/check.mjs'
  const lines = [navigator.userAgent, await new Promise((done) => { new Worker('/worker.mjs', { type: 'module' }).onmessage = (e) => done(e.data) })]
  try { lines.push('page, JSPI: ' + await check(av, av.fromUrl, true)) } catch (e) { lines.push('page, JSPI: ' + e.stack) }
  await fetch('/done', { method: 'POST', body: lines.join('\\n') })
</script>`
const made = { '/': ['text/html', page], '/check.mjs': ['text/javascript', check], '/worker.mjs': ['text/javascript', worker] }

inBrowser(process.argv[2], made, (text) => text.match(/4 of 4/g)?.length === 2)
