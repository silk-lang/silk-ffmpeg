// Files of sound and pictures in a page: what they have, and their frames with times. `index.d.ts` describes all of it.
import { MediaError, unpack } from './errors.js'
import { answer } from './source.js'

export { MediaError }

const BUILTIN = { mp4: () => new URL('./mp4.wasm', import.meta.url), webm: () => new URL('./webm.wasm', import.meta.url) }
const modules = new Map()
/** The module, compiled once for each address. Nothing is loaded before the first file is opened. */
const compiled = (given) => {
  if (given instanceof WebAssembly.Module) return given
  if (given instanceof ArrayBuffer || ArrayBuffer.isView(given)) return WebAssembly.compile(given)
  const url = String(typeof given === 'string' && Object.hasOwn(BUILTIN, given) ? BUILTIN[given]() : given ?? BUILTIN.mp4())
  if (!modules.has(url)) {
    const load = async () => {
      if (url.startsWith('file:') && globalThis.process?.versions?.node) return WebAssembly.compile(process.getBuiltinModule('node:fs').readFileSync(new URL(url)))
      let r
      try { r = await fetch(url) } catch (e) { throw new MediaError('module', `${url}: ${e.message}`) }
      if (!r.ok) throw new MediaError('module', `${url}: the server answers ${r.status}`)
      // Some servers do not know the type of the file, and then it is not compiled while it comes.
      return /^application\/wasm\b/.test(r.headers.get('content-type') ?? '') ? WebAssembly.compileStreaming(r) : WebAssembly.compile(await r.arrayBuffer())
    }
    const module = load()
    modules.set(url, module)
    module.catch(() => modules.delete(url))
  }
  return modules.get(url)
}

const sourceOf = (s, transfer) => {
  if (typeof s === 'string' || s instanceof URL) return { url: absolute(s) }
  if (s instanceof Blob) return { blob: s }
  if (s instanceof ArrayBuffer || (globalThis.SharedArrayBuffer && s instanceof SharedArrayBuffer)) s = new Uint8Array(s)
  if (ArrayBuffer.isView(s)) {
    const bytes = new Uint8Array(s.buffer, s.byteOffset, s.byteLength)
    return transfer && s.buffer instanceof ArrayBuffer ? { bytes, moved: [s.buffer] } : { bytes }
  }
  if (typeof s?.read === 'function') return { size: s.size, own: s }
  if (s?.url) return { url: absolute(s.url), headers: s.headers, credentials: s.credentials }
  throw new MediaError('argument', 'a source is a URL, a Blob, bytes, or an object with a function read')
}
const absolute = (url) => String(new URL(url, globalThis.document?.baseURI ?? globalThis.location?.href))

const NAMES = {
  I420: 'yuv420p', I422: 'yuv422p', I444: 'yuv444p', I420A: 'yuva420p', NV12: 'nv12', RGBA: 'rgba', RGBX: 'rgb0', BGRA: 'bgra', BGRX: 'bgr0', I420P10: 'yuv420p10le',
  I420P12: 'yuv420p12le', I422P10: 'yuv422p10le', I444P10: 'yuv444p10le',
}
const FORMATS = { yuvj420p: 'I420', yuvj422p: 'I422', yuvj444p: 'I444', ...Object.fromEntries(Object.entries(NAMES).map(([k, v]) => [v, k])) }
const PRIMARIES = { 1: 'bt709', 5: 'bt470bg', 6: 'smpte170m', 9: 'bt2020', 12: 'smpte432' }
const TRANSFERS = { 1: 'bt709', 6: 'smpte170m', 13: 'iec61966-2-1', 8: 'linear', 14: 'bt709', 15: 'bt709', 16: 'pq', 18: 'hlg' }
const MATRICES = { 0: 'rgb', 1: 'bt709', 5: 'bt470bg', 6: 'smpte170m', 9: 'bt2020-ncl' }

export class Picture {
  kind = 'picture'
  #give; #data
  constructor(item, give) {
    this.time = item.time; this.duration = item.duration; this.width = item.width; this.height = item.height; this.isKey = item.isKey
    this.pixelAspect = item.pixelAspect; this.color = item.color; this.frame = item.frame ?? null
    this.format = item.frame ? NAMES[item.frame.format] ?? null : item.format
    this.planes = item.frame ? null
      : item.planes.map(({ offset, stride, rowSize, rows }) => ({ data: item.data.subarray(offset, offset + stride * (rows - 1) + rowSize), stride, rowSize, rows }))
    this.#data = item.data; this.#give = give
  }

  /** The planes, also of a picture that WebCodecs decoded. */
  async read() {
    if (this.planes) return { format: this.format, planes: this.planes }
    if (!this.frame) throw new MediaError('closed', 'the picture is closed')
    const { frame } = this
    if (!this.format) throw new MediaError('unsupported', 'the browser does not say how this picture is stored')
    const data = new Uint8Array(frame.allocationSize()), layout = await frame.copyTo(data), { visibleRect: { width, height } } = frame
    const deep = /1[02]le$/.test(this.format) ? 2 : 1, isSub = /4(20|22)|nv12/.test(this.format), isLow = /420|nv12/.test(this.format)
    const planes = layout.map(({ offset, stride }, i) => {
      const isColor = i === 1 || i === 2, rows = isColor && isLow ? (height + 1) >> 1 : height
      const rowSize = layout.length === 1 ? width * 4 : (isColor && isSub ? (width + 1) >> 1 : width) * deep * (this.format === 'nv12' && isColor ? 2 : 1)
      return { data: data.subarray(offset, offset + stride * (rows - 1) + rowSize), stride, rowSize, rows }
    })
    return { format: this.format, planes }
  }

  /** A VideoFrame of the picture, which the caller closes. */
  toVideoFrame() {
    const timestamp = Math.round(this.time * 1e6)
    if (this.frame) return new VideoFrame(this.frame, { timestamp })
    if (!this.planes) throw new MediaError('closed', 'the picture is closed')
    const format = FORMATS[this.format]
    if (!format || !globalThis.VideoFrame) throw new MediaError('unsupported', `this browser has no VideoFrame for ${this.format}`)
    const c = this.color, offset = this.#data.byteOffset
    return new VideoFrame(this.#data, {
      format, timestamp, duration: Math.round(this.duration * 1e6), codedWidth: this.width, codedHeight: this.height,
      layout: this.planes.map((p) => ({ offset: p.data.byteOffset - offset, stride: p.stride })),
      colorSpace: {
        primaries: PRIMARIES[c.primaries] ?? null, transfer: TRANSFERS[c.transfer] ?? null, matrix: MATRICES[c.matrix] ?? null,
        fullRange: this.format.startsWith('yuvj') || (c.range ? c.range === 2 : null),
      },
    })
  }

  /** Gives the memory back. Everything that is not closed stays until the page drops it, and WebCodecs stops when too many pictures are open. */
  close() {
    this.frame?.close()
    if (this.#data) this.#give(this.#data.buffer)
    this.frame = this.planes = this.#data = null
  }
}

export class Sound {
  kind = 'sound'
  constructor(item) {
    this.time = item.time; this.duration = item.duration; this.samples = item.samples; this.sampleRate = item.sampleRate
    this.channels = Array.from({ length: item.channels }, (_, i) => item.data.subarray(i * item.samples, (i + 1) * item.samples))
  }
  close() {}
}

/** What the page has of one kind. */
class Line {
  got = []; waiting = []; isEnd = false; error = null; isMoving = null; asked = 0
  constructor(ahead) { this.ahead = ahead }
}

const trackOf = ({ setup, unit, canDecode, matrix, ...t }) => (matrix ? { ...t, matrix, rotation: turned(matrix) } : t)
/** Degrees with the clock. */
const turned = ([a, b]) => { const d = Math.round(Math.atan2(b, a) * 180 / Math.PI); return d < 0 ? d + 360 : d }

export class Media extends EventTarget {
  #port; #worker; #lines = {}; #seeks = new Map(); #id = 0; #isClosed = false; #ended = null

  /** @internal */
  constructor() { super() }

  static async open(source, { module, decoder = 'auto', tracks = {}, ahead = {}, transfer = false, worker = true, signal } = {}) {
    signal?.throwIfAborted()
    const from = sourceOf(source, transfer)
    const m = new Media()
    const ready = Promise.resolve(compiled(module)).catch((e) => { throw e instanceof MediaError ? e : new MediaError('module', `the module cannot be compiled: ${e.message}`) })
    if (worker && globalThis.Worker) m.#port = m.#worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
    else {
      const { port1, port2 } = new MessageChannel(), { Engine } = await import('./engine.js')
      const { own, moved, ...plain } = from
      new Engine(port2, plain)
      m.#port = port1
    }
    const opened = new Promise((done, failed) => {
      const fail = (e) => { m.#stop(e); failed(e) }
      m.#port.onmessage = ({ data }) => {
        if (data.opened) { m.#open(data.opened, ahead); done(m) } else if (data.refused) fail(unpack(data.refused)); else m.#message(data, from.own)
      }
      if (m.#worker) m.#worker.onerror = (e) => { e.preventDefault(); fail(new MediaError('internal', `the worker stopped: ${e.message ?? 'it cannot be loaded'}`)) }
      signal?.addEventListener('abort', () => fail(signal.reason), { once: true })
      ready.then((module) => {
        if (m.#isClosed) return
        const { own, moved, ...plain } = from
        if (m.#worker) m.#port.postMessage({ open: { source: plain, module, decoder, tracks } }, moved ?? [])
        else m.#port.postMessage({ open: { module, decoder, tracks } })
      }).catch(fail)
    })
    return opened
  }

  #open({ file, chosen, problems }, ahead) {
    this.format = file.format; this.start = file.start; this.duration = file.duration; this.tags = file.tags; this.tracks = file.tracks.map(trackOf)
    this.picture = this.sound = null
    this.problems = Object.fromEntries(Object.entries(problems).map(([k, e]) => [k, unpack(e)]))
    this.damage = { packets: 0, end: null }
    for (const [kind, { index, decoder }] of Object.entries(chosen)) {
      this[kind] = { ...this.tracks[index], decoder }
      // A frame of sound is about 20 ms, so this is a second of it.
      this.#lines[kind] = new Line(ahead[kind] ?? (kind === 'picture' ? 4 : 48))
    }
  }

  #message(m, source) {
    if (m.item) {
      const line = this.#lines[m.item.kind]
      const item = m.item.kind === 'picture' ? new Picture(m.item, (buffer) => { if (!this.#isClosed) this.#port.postMessage({ recycle: buffer }, [buffer]) }) : new Sound(m.item)
      if (line.isMoving !== null || this.#isClosed) return item.close()
      line.asked--
      if (line.waiting.length) { line.waiting.shift().done(item); this.#ask(line, m.item.kind) } else line.got.push(item)
    } else if (m.end || m.failed) {
      const line = this.#lines[m.end ?? m.failed]
      if (line.isMoving !== null) return
      line.isEnd = true
      if (m.failed) line.error = unpack(m.error)
      else if (m.damage.packets || m.damage.end) {
        this.damage = { packets: this.damage.packets + m.damage.packets, end: this.damage.end ?? m.damage.end }
        this.dispatchEvent(new Event('damage'))
      }
      this.#settle(line)
    } else if (m.changed) {
      this[m.changed].decoder = m.decoder
      this[m.changed].reason = unpack(m.error)
      this.dispatchEvent(new Event('decoder'))
    } else if (m.arrived) {
      const line = this.#lines[m.kind]
      if (line.isMoving !== m.arrived) return
      line.isMoving = null
      if (line.waiting.length || line.isUsed) this.#ask(line, m.kind)
    } else if (m.sought) {
      const s = this.#seeks.get(m.sought)
      this.#seeks.delete(m.sought)
      if (!m.error) return s.done()
      const e = unpack(m.error)
      for (const line of Object.values(this.#lines)) if (line.isMoving === m.sought) { line.isMoving = null; line.isEnd = true; line.error = e; this.#settle(line) }
      s.failed(e)
    } else if (m.read !== undefined) answer(source, m, (r) => { if (!this.#isClosed) this.#port.postMessage(r) })
    else if (m.closed) this.#ended?.()
  }
  #settle(line) {
    for (const w of line.waiting.splice(0)) if (line.error) w.failed(line.error); else w.done(null)
  }
  /** Asks for as much as may wait here, and for what somebody waits for now. */
  #ask(line, kind) {
    if (line.isEnd || line.isMoving !== null) return
    const count = Math.max(line.ahead, 1) + line.waiting.length - line.got.length - line.asked
    if (count <= 0) return
    line.isUsed = true
    line.asked += count
    this.#port.postMessage({ more: kind, count })
  }

  #next(kind) {
    if (this.#isClosed) return Promise.reject(new MediaError('closed', 'the file is closed'))
    const line = this.#lines[kind]
    if (!line) return Promise.resolve(null)
    if (line.got.length && !line.waiting.length) { const item = line.got.shift(); this.#ask(line, kind); return Promise.resolve(item) }
    if (line.isEnd) return line.error ? Promise.reject(line.error) : Promise.resolve(null)
    return new Promise((done, failed) => { line.waiting.push({ done, failed }); this.#ask(line, kind) })
  }
  nextPicture() { return this.#next('picture') }
  nextSound() { return this.#next('sound') }

  async *#all(kind) { for (let f; (f = await this.#next(kind));) yield f }
  pictures() { return this.#all('picture') }
  sounds() { return this.#all('sound') }
  /** Pictures and sound in the order of their times. */
  async *[Symbol.asyncIterator]() {
    let p = await this.nextPicture(), s = await this.nextSound()
    while (p || s) {
      if (p && !(s && s.time <= p.time)) { yield p; p = await this.nextPicture() } else { yield s; s = await this.nextSound() }
    }
  }

  seek(seconds, { exact = true, only } = {}) {
    if (this.#isClosed) return Promise.reject(new MediaError('closed', 'the file is closed'))
    if (!Number.isFinite(seconds)) return Promise.reject(new MediaError('argument', 'a time is a finite number of seconds'))
    const id = ++this.#id, kinds = Object.keys(this.#lines).filter((k) => !only || k === only)
    for (const k of kinds) {
      const line = this.#lines[k]
      for (const f of line.got.splice(0)) f.close()
      line.isMoving = id; line.isEnd = false; line.error = null; line.asked = 0
    }
    return new Promise((done, failed) => { this.#seeks.set(id, { done, failed }); this.#port.postMessage({ seek: seconds, isExact: exact, kinds, id }) })
  }

  /** Says which time is heard now, so that pictures that come too late are left out before they are copied. Null when nothing plays. */
  setClock(seconds, rate = 1) {
    if (!this.#isClosed) this.#port.postMessage({ clock: seconds === null ? null : { media: seconds, at: performance.timeOrigin + performance.now(), rate } })
  }

  #stop(error) {
    if (this.#isClosed) return
    this.#isClosed = true
    for (const line of Object.values(this.#lines)) {
      for (const f of line.got.splice(0)) f.close()
      line.isEnd = true; line.error = error; this.#settle(line)
    }
    for (const s of this.#seeks.values()) s.failed(error)
    this.#seeks.clear()
    if (this.#worker) this.#worker.terminate()
    else {
      this.#port.postMessage({ close: true })
      return new Promise((done) => { this.#ended = () => { this.#port.close(); done() } })
    }
  }
  /** Ends the decoders and gives all memory back. Frames that the page still has stay until it closes them. */
  async close() { await this.#stop(new MediaError('closed', 'the file is closed')) }
}

export const open = (source, options) => Media.open(source, options)
