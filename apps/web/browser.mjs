// A page in a real browser, for `browser_test.mjs` here and in `apps/npm`: a server for the repository with ranges, and Chrome on a profile of its own.
import { spawn } from 'node:child_process'
import { createReadStream, mkdtempSync, rmSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, normalize } from 'node:path'


const root = new URL('../../', import.meta.url).pathname
const types = { mjs: 'text/javascript', js: 'text/javascript', wasm: 'application/wasm' }

/** Opens `/` of `made`, from addresses to types and texts, and ends the program with what `isRight` says of the text that the page sends to `/done`. `places` has directories outside of the repository. */
export const inBrowser = (chromePath, made, isRight, places = {}) => {
  const profile = mkdtempSync(join(tmpdir(), 'browser-test-'))
  let chrome
  // Chrome's helpers write to the profile until they end too, so the whole group is stopped before it is deleted.
  const finish = (code) => { chrome.once('exit', () => { rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); process.exit(code) }); process.kill(-chrome.pid, 'SIGKILL') }
  const server = createServer((q, r) => {
    if (q.url === '/done') {
      let body = ''
      q.on('data', (d) => { body += d })
      q.on('end', () => { r.end(); console.log(body); finish(isRight(body) ? 0 : 1) })
    } else if (made[q.url]) {
      r.setHeader('content-type', made[q.url][0]); r.end(made[q.url][1])
    } else {
      try {
        const place = Object.keys(places).find((p) => q.url.startsWith(p)), path = place ? join(places[place], normalize(q.url.slice(place.length - 1))) : join(root, normalize(q.url)), { size } = statSync(path), range = /bytes=(\d+)-(\d+)/.exec(q.headers.range ?? '')
        r.setHeader('content-type', types[path.split('.').pop()] ?? 'application/octet-stream')
        const [start, end] = range ? [+range[1], Math.min(+range[2], size - 1)] : [0, size - 1]
        if (range) { r.statusCode = 206; r.setHeader('content-range', `bytes ${start}-${end}/${size}`) }
        createReadStream(path, { start, end }).pipe(r)
      } catch { r.statusCode = 404; r.end() }
    }
  })
  server.listen(0, '127.0.0.1', () => {
    const flags = ['--headless=new', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), '--disable-gpu', '--no-proxy-server', `--user-data-dir=${profile}`]
    chrome = spawn(chromePath ?? 'google-chrome', [...flags, `http://127.0.0.1:${server.address().port}/`], { stdio: 'ignore', detached: true })
  })
  setTimeout(() => { console.log('no answer after a minute'); finish(1) }, 60000)
}
