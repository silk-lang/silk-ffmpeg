// Where the bytes of a file come from. A source is `{ size, read(at, length) }`: `size` is undefined when it is not known, and `read` gives a Uint8Array
// with some bytes from `at` on, an empty one at the end, or a promise for one. The module asks for small pieces, so what is slow to ask reads ahead.
import { MediaError } from './errors.js'

const FIRST = 1 << 16, JUMP = 1 << 15, MOST = 1 << 20, KEPT = 1 << 24, SHARED = 1 << 20

export const fromBytes = (bytes) => ({ size: bytes.length, isAsync: false, read: (at, n) => bytes.subarray(at, at + n) })

/** Keeps the last 16 MB of what `load(at, length)` gives. Pieces that follow each other get longer, up to 1 MB. */
class Cache {
  #size; #load; #parts = []; #kept = 0; #turn = 0; #coming = null
  constructor(size, load, isAsync) { this.#size = size; this.#load = load; this.isAsync = isAsync; this.loaded = 0; this.requests = 0 }
  get size() { return this.#size }

  add(at, bytes) {
    this.loaded += bytes.length
    if (!bytes.length) return
    this.#parts.push({ at, end: at + bytes.length, bytes, used: ++this.#turn })
    this.#kept += bytes.length
    while (this.#kept > KEPT && this.#parts.length > 1) {
      let old = 0
      for (let i = 1; i < this.#parts.length; i++) if (this.#parts[i].used < this.#parts[old].used) old = i
      this.#kept -= this.#parts[old].bytes.length
      this.#parts.splice(old, 1)
    }
  }
  #find(at) { return this.#parts.find((p) => at >= p.at && at < p.end) }
  #length(at, least) {
    const before = this.#parts.find((p) => p.end === at)
    let n = Math.max(least, before ? Math.min(before.bytes.length * 2, MOST) : JUMP)
    for (const p of this.#parts) if (p.at > at) n = Math.min(n, p.at - at)
    return this.#size === undefined ? n : Math.min(n, this.#size - at)
  }

  async whole() {
    const parts = []
    let at = 0
    for (let b; at !== this.#size && (b = await this.#load(at, Math.min(1 << 26, (this.#size ?? Infinity) - at))).length; at += b.length) parts.push(b)
    if (parts.length === 1) return parts[0]
    const all = new Uint8Array(at)
    parts.reduce((k, b) => { all.set(b, k); return k + b.length }, 0)
    return all
  }

  read(at, n) {
    if (this.#size !== undefined && at >= this.#size) return new Uint8Array()
    const p = this.#find(at)
    if (p) {
      p.used = ++this.#turn
      // The next piece is on its way before this one ends.
      if (this.isAsync && !this.#coming && at - p.at > p.bytes.length / 2 && p.bytes.length > JUMP && !this.#find(p.end) && !(p.end >= this.#size)) this.#begin(p.end, 1).catch(() => {})
      return p.bytes.subarray(at - p.at, at - p.at + n)
    }
    if (this.isAsync) return this.#wait(at, n)
    const length = this.#length(at, n)
    this.requests++
    const bytes = this.#load(at, length)
    this.add(at, bytes)
    return bytes.subarray(0, n)
  }
  async #begin(at, n) {
    const length = this.#length(at, n)
    this.requests++
    this.#coming = (async () => { this.add(at, await this.#load(at, length)) })()
    try { await this.#coming } finally { this.#coming = null }
  }
  async #wait(at, n) {
    while (this.#coming) await this.#coming.catch(() => {})
    if (!this.#find(at)) await this.#begin(at, n)
    const p = this.#find(at)
    return p ? p.bytes.subarray(at - p.at, at - p.at + n) : new Uint8Array()
  }
}

export const fromBlob = (blob) => {
  if (globalThis.FileReaderSync) {
    const reader = new FileReaderSync()
    return new Cache(blob.size, (at, n) => {
      try { return new Uint8Array(reader.readAsArrayBuffer(blob.slice(at, at + n))) } catch (e) { throw gone(e) }
    }, false)
  }
  return new Cache(blob.size, async (at, n) => {
    try { return new Uint8Array(await blob.slice(at, at + n).arrayBuffer()) } catch (e) { throw gone(e) }
  }, true)
}
const gone = (e) => new MediaError('source', `the file cannot be read any more: ${e.message}`)

// A server that answers with the whole file is used as it is. Only what it says about ranges may be believed.
const wrong = (url, status) => new MediaError('source', status ? `${url}: the server answers ${status}` : `${url}: no answer from the server`)
const headerSize = (get) => {
  const all = /\/(\d+)$/.exec(get('content-range') ?? '')
  return all ? Number(all[1]) : undefined
}
const version = (get) => get('etag') ?? get('last-modified')
/** The bytes of an answer to `at` and `n`. */
const part = (url, tag, at, n, status, get, body) => {
  if (status === 416) return new Uint8Array()
  if (status !== 200 && status !== 206) throw wrong(url, status)
  if (tag !== null && version(get) !== null && version(get) !== tag) throw new MediaError('source', `${url}: the file changed while it was read`)
  const bytes = new Uint8Array(body)
  return status === 200 ? bytes.subarray(at, at + n) : bytes
}
const range = (at, n) => `bytes=${at}-${at + n - 1}`

/** With promises, for engines that can suspend WebAssembly. */
export const fromUrl = async (url, { headers = {}, credentials = 'same-origin' } = {}, signal) => {
  const ask = async (more, method = 'GET') => {
    for (let isAgain = false; ; isAgain = true) {
      try {
        const r = await fetch(url, { method, headers: { ...headers, ...more }, credentials, signal })
        if (r.status >= 500 && !isAgain) continue
        return { status: r.status, get: (h) => r.headers.get(h), body: await r.arrayBuffer() }
      } catch (e) { if (isAgain || signal?.aborted) throw wrong(url, 0) }
    }
  }
  const first = await ask({ range: range(0, FIRST) })
  if (first.status === 200) return fromBytes(new Uint8Array(first.body))
  const bytes = part(url, null, 0, FIRST, first.status, first.get, first.body)
  let size = first.status === 416 ? 0 : headerSize(first.get)
  if (size === undefined) size = bytes.length < FIRST ? bytes.length : lengthOf(await ask({}, 'HEAD'))
  const tag = version(first.get)
  const cache = new Cache(size, async (at, n) => { const r = await ask({ range: range(at, n) }); return part(url, tag, at, n, r.status, r.get, r.body) }, true)
  cache.add(0, bytes)
  return cache
}
const lengthOf = ({ status, get }) => (status === 200 && get('content-length') ? Number(get('content-length')) : undefined)

/** With requests that block, which only workers have. */
export const fromUrlSync = (url, { headers = {}, credentials = 'same-origin' } = {}) => {
  const ask = (more, method = 'GET') => {
    for (let isAgain = false; ; isAgain = true) {
      const x = new XMLHttpRequest()
      x.open(method, url, false)
      x.responseType = 'arraybuffer'
      x.withCredentials = credentials === 'include'
      for (const [k, v] of Object.entries({ ...headers, ...more })) x.setRequestHeader(k, v)
      try { x.send() } catch { if (isAgain) throw wrong(url, 0); continue }
      if (x.status >= 500 && !isAgain) continue
      return { status: x.status, get: (h) => x.getResponseHeader(h), body: x.response }
    }
  }
  const first = ask({ range: range(0, FIRST) })
  if (first.status === 200) return fromBytes(new Uint8Array(first.body))
  const bytes = part(url, null, 0, FIRST, first.status, first.get, first.body)
  let size = first.status === 416 ? 0 : headerSize(first.get)
  if (size === undefined) size = bytes.length < FIRST ? bytes.length : lengthOf(ask({}, 'HEAD'))
  const tag = version(first.get)
  const cache = new Cache(size, (at, n) => { const r = ask({ range: range(at, n) }); return part(url, tag, at, n, r.status, r.get, r.body) }, false)
  cache.add(0, bytes)
  return cache
}

/** `read` of the page, for an engine in a worker. `ask(message)` posts to the page, and `answers` gets what comes back for each number. */
export const fromPage = (size, ask, answers, canSuspend) => {
  if (canSuspend) {
    let last = 0
    return new Cache(size, (at, n) => new Promise((done, failed) => {
      const id = ++last
      answers.set(id, { done, failed })
      ask({ read: id, at, length: n })
    }), true)
  }
  if (!globalThis.crossOriginIsolated) {
    throw new MediaError('unsupported', 'this browser needs cross-origin isolation for a source with a read function: give a Blob, a URL or the bytes')
  }
  const state = new Int32Array(new SharedArrayBuffer(8)), room = new Uint8Array(new SharedArrayBuffer(SHARED))
  return new Cache(size, (at, n) => {
    Atomics.store(state, 0, 0)
    ask({ read: 0, at, length: Math.min(n, SHARED), state, room })
    Atomics.wait(state, 0, 0)
    if (state[1] < 0) throw new MediaError('source', new TextDecoder().decode(room.slice(0, -state[1])))
    return room.slice(0, state[1])
  }, false)
}

/** The other half of `fromPage`: answers a message of `ask`. */
export const answer = async (source, m, reply) => {
  let bytes, error
  try {
    bytes = await source.read(m.at, m.length)
    if (!(bytes instanceof Uint8Array)) throw new TypeError('`read` has to give a Uint8Array')
    if (bytes.length > m.length) bytes = bytes.subarray(0, m.length)
  } catch (e) { error = `the source cannot be read: ${e?.message ?? e}` }
  if (!m.state) return reply({ answer: m.read, bytes, error })
  const text = error === undefined ? bytes : new TextEncoder().encode(error).subarray(0, SHARED)
  m.room.set(text)
  m.state[1] = error === undefined ? text.length : -Math.max(text.length, 1)
  Atomics.store(m.state, 0, 1)
  Atomics.notify(m.state, 0)
}
