// The JavaScript half of av.wasm. It needs no bundler and nothing of node, and it knows no format or codec.
//
// A source of bytes is `{ size, read(at, length) }`. `size` may be undefined. `read` returns up to `length` bytes as a Uint8Array, and an
// empty one at the end. When it returns a promise, the engine needs JSPI (WebAssembly.Suspending), and every call into the module
// returns a promise too. Without JSPI run the module in a worker with `fromUrlSync` or with bytes in memory.

export class MediaError extends Error {
  constructor(code, text) { super(text || `error ${code}`); this.name = 'MediaError'; this.code = code }
}

export const fromBytes = (bytes) => ({ size: bytes.length, read: (at, n) => bytes.subarray(at, at + n) })

/** For Blob and File. */
export const fromBlob = (blob) => ({ size: blob.size, read: async (at, n) => new Uint8Array(await blob.slice(at, at + n).arrayBuffer()) })

/** Ranges of a URL. The server has to support them. */
export const fromUrl = async (url) => {
  const head = await fetch(url, { headers: { range: 'bytes=0-0' } })
  await head.arrayBuffer()
  if (head.status !== 206) throw new MediaError(5, `${url}: the server answers ${head.status} to a range`)
  const size = Number(head.headers.get('content-range').split('/')[1])
  return {
    size,
    read: async (at, n) => {
      if (at >= size) return new Uint8Array()
      const r = await fetch(url, { headers: { range: `bytes=${at}-${Math.min(at + n, size) - 1}` } })
      if (r.status !== 206) throw new MediaError(5, `${url}: ${r.status}`)
      return new Uint8Array(await r.arrayBuffer())
    },
  }
}

/** The same for workers, where a request may block. */
export const fromUrlSync = (url) => {
  const get = (range) => {
    const x = new XMLHttpRequest()
    x.open('GET', url, false)
    x.responseType = 'arraybuffer'
    x.setRequestHeader('range', range)
    x.send()
    if (x.status !== 206) throw new MediaError(5, `${url}: ${x.status}`)
    return x
  }
  const size = Number(get('bytes=0-0').getResponseHeader('content-range').split('/')[1])
  return { size, read: (at, n) => at >= size ? new Uint8Array() : new Uint8Array(get(`bytes=${at}-${Math.min(at + n, size) - 1}`).response) }
}

/** A file in memory that the module writes. */
class Written {
  #bytes = new Uint8Array(1 << 12); #length = 0
  /** What others write under the same name "-". On a computer they share the standard output; here each one's text stays in one piece. */
  others = []
  write(b) {
    if (this.#length + b.length > this.#bytes.length) {
      const more = new Uint8Array(Math.max(this.#bytes.length * 2, this.#length + b.length))
      more.set(this.#bytes); this.#bytes = more
    }
    this.#bytes.set(b, this.#length); this.#length += b.length
  }
  rewrite(at, b) { this.#bytes.set(b, at) }
  read(at, n) { return this.bytes.subarray(at, at + n) }
  get bytes() { return this.#bytes.subarray(0, this.#length) }
  get all() {
    if (!this.others.length) return this.bytes
    const parts = [this, ...this.others].map((f) => f.bytes), all = new Uint8Array(parts.reduce((n, b) => n + b.length, 0))
    parts.reduce((n, b) => { all.set(b, n); return n + b.length }, 0)
    return all
  }
}

const compareBytes = (a, b) => {
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] - b[i]
  return a.length - b.length
}

export class Module {
  #x; #files = []; #players = []; #log = []; #error = null; #async; #paths = {}; #find; #create; #made = []

  /** `module` is a WebAssembly.Module. Set `async` when a source answers with promises. */
  static async load(module, { async = false } = {}) {
    if (async && !WebAssembly.Suspending) throw new MediaError(38, 'this engine has no JSPI, so sources must answer at once')
    const m = new Module()
    m.#async = async
    const at = (p, n) => new Uint8Array(m.#x.memory.buffer, p, n)
    const text = (p, n) => new TextDecoder().decode(at(p, n))
    const named = (p, n) => text(p, n).replace(/^file:/, '')
    const place = (to, n, b) => { if (b.length > n) return -5; at(to, n).set(b); return b.length }
    const guard = (f) => { try { return f() } catch (e) { m.#error = e; return -5 } }
    const read = (id, offset, to, n) => m.#files[id].read(Number(offset), n)
    const suspending = (f) => (async ? new WebAssembly.Suspending(f) : f)
    const env = {
      hostLog: (p, n) => { m.#log.push(text(p, n)); return 0 },
      hostNow: () => Date.now(), hostSeed: () => crypto.getRandomValues(new BigInt64Array(1))[0],
      hostOpen: suspending((p, n, forWriting) => {
        const path = named(p, n)
        if (forWriting && path !== '-') {
          let made
          try { made = m.#create?.(path) } catch { return -2 }
          if (made) { m.#made.push(made); m.#paths[path] = made; return m.#files.push(made) - 1 }
        }
        if (forWriting) {
          const file = new Written(), first = path === '-' && Object.hasOwn(m.#paths, path) && m.#paths[path]
          if (first instanceof Written) first.others.push(file)
          else m.#paths[path] = file
          return m.#files.push(file) - 1
        }
        const look = () => (Object.hasOwn(m.#paths, path) ? m.#paths[path] : m.#find?.(path))
        const add = (f) => (f ? m.#files.push(f) - 1 : -2)
        return async ? Promise.resolve().then(look).then(add, (e) => { m.#error = e; return -5 }) : guard(() => add(look()))
      }),
      hostClose: (id) => guard(() => { const file = m.#files[id]; m.#files[id] = null; if (m.#made.includes(file)) file.close(); return 0 }),
      hostList: (p, n, to, room) => {
        const folder = named(p, n).replace(/([^/])$/, '$1/')
        const names = new Set(Object.keys(m.#paths).filter((k) => k !== '-' && k.startsWith(folder)).map((k) => k.slice(folder.length).split('/')[0]))
        const all = [...names].map((k) => new TextEncoder().encode(k + '\0')).sort(compareBytes)
        const size = all.reduce((sum, b) => sum + b.length, 0)
        if (size <= room) all.reduce((q, b) => { at(q, b.length).set(b); return q + b.length }, to)
        return size
      },
      hostSize: (id) => BigInt(m.#files[id].size ?? -1),
      hostReadAt: async
        ? new WebAssembly.Suspending(async (id, offset, to, n) => {
          try { return place(to, n, await read(id, offset, to, n)) } catch (e) { m.#error = e; return -5 }
        })
        : (id, offset, to, n) => guard(() => place(to, n, read(id, offset, to, n))),
      hostWrite: (id, p, n) => guard(() => { m.#files[id].write(at(p, n)); return 0 }),
      hostRewrite: (id, offset, p, n) => guard(() => { m.#files[id].rewrite(Number(offset), at(p, n)); return 0 }),
    }
    m.#x = (await WebAssembly.instantiate(module, { env })).exports
    return m
  }

  #call(name, ...args) {
    this.#log = []; this.#error = null
    return (this.#async ? WebAssembly.promising(this.#x[name]) : this.#x[name])(...args)
  }
  #fail(code) { return this.#error ?? new MediaError(code, this.#log.join(': ')) }

  /**
   * The command line: `args` as for ffmpeg, `files` a source for each input path. "-" is the output that `text` has. Formats that open other
   * files, such as sequences of pictures and playlists, find them in `files` too. `find` gets the names that are not there and answers with a
   * source or nothing, or with a promise when `async` is set. An output is a file in memory and in `files` of the answer. With `create`, each but
   * "-" goes where `create(path)` says instead: to an object with `write(bytes)`, `rewrite(at, bytes)`, `read(at, n)`, `size` and `close()`, which
   * may come twice, or into memory when it answers with nothing. When it throws, the output does not open. Copy the bytes that have to stay.
   */
  async run(args, files = {}, find, create) {
    const bytes = new TextEncoder().encode(args.map((a) => a + '\0').join(''))
    this.#files = []; this.#paths = { ...files }; this.#find = find; this.#create = create; this.#made = []
    const p = this.#x.av_alloc(bytes.length)
    if (!p && bytes.length) throw new MediaError(244, 'Out of memory')
    new Uint8Array(this.#x.memory.buffer, p, bytes.length).set(bytes)
    try {
      const code = await this.#call('av_command', p, bytes.length)
      for (const file of this.#made) file.close()
      if (this.#error) throw this.#error
      const written = Object.fromEntries(Object.entries(this.#paths).filter(([, f]) => f instanceof Written).map(([k, f]) => [k, f.all]))
      return { code, log: this.#log, files: written, text: written['-'] ? new TextDecoder().decode(written['-']) : '' }
    } finally { this.#x.av_free(p, bytes.length) }
  }

  /** Decoded frames of the best pictures and the best sound, in the order of the file. `files` and `find` are for other files, as for `run`. */
  async open(source, files = {}, find) {
    const file = this.#players.push(source) - 1
    const use = () => { this.#files = this.#players; this.#paths = files; this.#find = find; this.#create = undefined }
    use()
    const session = await this.#call('av_player_open', file)
    if (!session) throw this.#fail(this.#x.av_failure())
    return new Player({
      next: async () => {
        use()
        const r = await this.#call('av_player_next', session)
        if (r < 0) throw this.#fail(-r)
        if (r === 0) return null
        const memory = this.#x.memory.buffer, v = new DataView(memory, this.#x.av_player_frame(session), 120)
        const word = (i) => v.getUint32(8 + i * 4, true)
        const time = word(0) ? v.getFloat64(0, true) : null
        // Views into the module that end with the next call. Copy what has to stay, as AudioBuffer.copyToChannel and VideoFrame do.
        if (r === 1) {
          const [data, planeSize, samples, channels, sampleRate] = [1, 2, 3, 4, 5].map(word)
          return { kind: 'sound', samples, sampleRate, time, channels: Array.from({ length: channels }, (_, i) => new Float32Array(memory, data + i * planeSize, samples)) }
        }
        const [width, height, isKey, name, nameSize] = [6, 7, 8, 9, 10].map(word)
        const planes = [11, 15, 19, 23].map((i) => [0, 1, 2, 3].map((k) => word(i + k))).filter(([data]) => data)
          .map(([data, stride, rowSize, rows]) => ({ data: new Uint8Array(memory, data, stride * (rows - 1) + rowSize), stride, rowSize, rows }))
        return { kind: 'picture', width, height, format: new TextDecoder().decode(new Uint8Array(memory, name, nameSize)), isKey: isKey === 1, time, planes }
      },
      seek: async (seconds) => {
        use()
        const r = await this.#call('av_player_seek', session, seconds)
        if (r < 0) throw this.#fail(-r)
      },
      close: () => { this.#x.av_player_close(session); this.#players[file] = null },
    })
  }
  get memoryBytes() { return this.#x.memory.buffer.byteLength }
}

class Player {
  #p
  constructor(p) { this.#p = p }
  next() { return this.#p.next() }
  seek(seconds) { return this.#p.seek(seconds) }
  close() { this.#p?.close(); this.#p = null }
  async *[Symbol.asyncIterator]() { for (let f; (f = await this.next());) yield f }
}
