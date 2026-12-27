// node browser_test.mjs [CHROME]
// av.mjs in a real browser, with ranges of a URL: in a worker with requests that block, and in the page with JSPI. node has neither.
import { spawn } from 'node:child_process'
import { createReadStream, mkdtempSync, rmSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, normalize } from 'node:path'

const root = new URL('../../', import.meta.url).pathname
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
const types = { mjs: 'text/javascript', wasm: 'application/wasm' }

const profile = mkdtempSync(join(tmpdir(), 'browser-test-'))
let chrome
// Chrome's helpers write to the profile until they end too, so the whole group is stopped before it is deleted.
const finish = (code) => { chrome.once('exit', () => { rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); process.exit(code) }); process.kill(-chrome.pid, 'SIGKILL') }
const server = createServer((q, r) => {
  if (q.url === '/done') {
    let body = ''
    q.on('data', (d) => { body += d })
    q.on('end', () => { r.end(); console.log(body); finish(body.match(/4 of 4/g)?.length === 2 ? 0 : 1) })
  } else if (made[q.url]) {
    r.setHeader('content-type', made[q.url][0]); r.end(made[q.url][1])
  } else {
    try {
      const path = join(root, normalize(q.url)), { size } = statSync(path), range = /bytes=(\d+)-(\d+)/.exec(q.headers.range ?? '')
      r.setHeader('content-type', types[path.split('.').pop()] ?? 'application/octet-stream')
      const [start, end] = range ? [+range[1], Math.min(+range[2], size - 1)] : [0, size - 1]
      if (range) { r.statusCode = 206; r.setHeader('content-range', `bytes ${start}-${end}/${size}`) }
      createReadStream(path, { start, end }).pipe(r)
    } catch { r.statusCode = 404; r.end() }
  }
})
server.listen(0, '127.0.0.1', () => {
  const flags = ['--headless=new', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), '--disable-gpu', '--no-proxy-server', `--user-data-dir=${profile}`]
  chrome = spawn(process.argv[2] ?? 'google-chrome', [...flags, `http://127.0.0.1:${server.address().port}/`], { stdio: 'ignore', detached: true })
})
setTimeout(() => { console.log('no answer after a minute'); finish(1) }, 60000)
