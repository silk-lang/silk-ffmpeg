// The JavaScript half of the module: `packages/wasm/src/page_tracks.silk` has the other one, with the structs that are read here.
import { MediaError } from './errors.js'

export const canSuspend = typeof WebAssembly === 'object' && 'Suspending' in WebAssembly

const KEY = 1, DISCARD = 4
const known = (n) => (Number.isNaN(n) ? null : n)
const copyText = (view, at) => {
  const n = view.getUint32(at + 4, true)
  return n ? new TextDecoder().decode(new Uint8Array(view.buffer, view.getUint32(at, true), n)) : ''
}
const copyBytes = (view, at) => {
  const n = view.getUint32(at + 4, true)
  return n ? new Uint8Array(view.buffer, view.getUint32(at, true), n).slice() : null
}
const color = (v, at) => ({
  range: v.getUint32(at, true), primaries: v.getUint32(at + 4, true), transfer: v.getUint32(at + 8, true), matrix: v.getUint32(at + 12, true),
  location: v.getUint32(at + 16, true),
})
const ratio = (v, at) => { const n = v.getInt32(at, true), d = v.getInt32(at + 4, true); return n > 0 && d > 0 ? n / d : 1 }

/** An instance of the module. Its calls run one behind the other: a call that waits for bytes still has its part of the stack. */
export class Instance {
  #x; #files = []; #error = null; #log = []; #isAsync; #last = Promise.resolve()

  static async create(module, isAsync) {
    const m = new Instance()
    m.#isAsync = isAsync
    const guard = (f) => { try { return f() } catch (e) { m.#error = e; return -5 } }
    const place = (to, n, b) => { new Uint8Array(m.#x.memory.buffer, to, n).set(b); return b.length }
    const env = {
      hostLog: (p, n) => { m.#log.push(new TextDecoder().decode(new Uint8Array(m.#x.memory.buffer, p, n))); return 0 },
      hostSize: (id) => BigInt(m.#files[id].size ?? -1),
      hostReadAt: isAsync
        ? new WebAssembly.Suspending(async (id, at, to, n) => {
          try { return place(to, n, await m.#files[id].read(Number(at), n)) } catch (e) { m.#error = e; return -5 }
        })
        : (id, at, to, n) => guard(() => place(to, n, m.#files[id].read(Number(at), n))),
      // A module with formats that open other files asks for them. A page has none.
      hostOpen: () => -2, hostClose: () => 0, hostList: () => 0, hostWrite: () => -5, hostRewrite: () => -5,
      hostNow: () => Date.now(), hostSeed: () => crypto.getRandomValues(new BigInt64Array(1))[0],
    }
    try { m.#x = (await WebAssembly.instantiate(module, { env })).exports } catch (e) {
      throw new MediaError('module', `the module does not fit this version of the package: ${e.message}`)
    }
    if (!m.#x.av_tracks_open) throw new MediaError('module', 'the module has no av_tracks_open: build it for this version of the package')
    return m
  }

  /** Runs `f` alone. `call` runs an exported function, which may wait for bytes. */
  alone(f) {
    const r = this.#last.then(() => f(this.#x))
    this.#last = r.catch(() => {})
    return r
  }
  async call(name, ...args) {
    this.#error = null; this.#log = []
    try { return await (this.#isAsync ? WebAssembly.promising(this.#x[name]) : this.#x[name])(...args) } catch (e) {
      // The memory of the module cannot be trusted after it.
      throw new MediaError('internal', `the module stopped: ${e.message}`, { cause: e })
    } finally { if (this.#error) throw this.#error }
  }
  view() { return new DataView(this.#x.memory.buffer) }
  problem() { return this.#log.join(': ') || 'an error without a name' }
  addFile(source) { return this.#files.push(source) - 1 }
  removeFile(id) { this.#files[id] = null }
  get memoryBytes() { return this.#x.memory.buffer.byteLength }
}

/** A file that is open in the module, and the stream of it that is read. */
export class Tracks {
  #m; #p; #file; #source

  static open(instance, source) {
    return instance.alone(async (x) => {
      const t = new Tracks()
      t.#m = instance; t.#source = source; t.#file = instance.addFile(source)
      t.#p = await instance.call('av_tracks_open', t.#file)
      if (!t.#p) {
        const code = x.av_failure(), text = instance.problem()
        instance.removeFile(t.#file)
        throw new MediaError(code === 244 ? 'memory' : 'format', text)
      }
      return t
    })
  }
  get source() { return this.#source }
  get instance() { return this.#m }

  /** What the file has. */
  describe() {
    return this.#m.alone((x) => {
      const p = this.#p, f = x.av_tracks_file(p), v = this.#m.view()
      const tags = (track) => {
        const all = {}
        for (let i = 0, t; (t = x.av_tracks_tag(p, track, i)); i++) { const v = this.#m.view(); all[copyText(v, t)] = copyText(v, t + 8) }
        return all
      }
      const file = { format: copyText(v, f + 24), start: known(v.getFloat64(f, true)) ?? 0, duration: known(v.getFloat64(f + 8, true)), tags: tags(-1), tracks: [] }
      for (let i = 0; i < v.getUint32(f + 16, true); i++) file.tracks.push({ ...this.#track(x.av_tracks_track(p, i)), index: i, tags: tags(i) })
      const picture = x.av_tracks_best_picture(p)
      return { file, picture, sound: x.av_tracks_best_sound(p, picture) }
    })
  }
  #track(t) {
    const v = this.#m.view(), word = (i) => v.getUint32(t + i, true), kind = ['picture', 'sound', 'data', 'text', 'attachment'][word(24)]
    const track = {
      kind, codec: copyText(v, t + 36), canDecode: word(28) === 1, isCover: (word(32) & 0x400) !== 0, isDefault: (word(32) & 1) !== 0,
      start: known(v.getFloat64(t, true)), duration: known(v.getFloat64(t + 8, true)), profile: v.getInt32(t + 104, true), level: v.getInt32(t + 108, true),
      setup: copyBytes(v, t + 44), unit: [v.getInt32(t + 52, true), v.getInt32(t + 56, true)],
    }
    if (kind === 'picture') {
      const m = Array.from({ length: 9 }, (_, i) => v.getInt32(t + 116 + i * 4, true))
      Object.assign(track, {
        width: word(60), height: word(64), frameRate: v.getFloat64(t + 16, true), pixelAspect: ratio(v, t + 96), color: color(v, t + 76),
        // Where the right and the lower side of the picture go: x' = a x + c y, y' = b x + d y.
        matrix: word(112) ? [m[0], m[1], m[3], m[4]].map((n) => n / 65536) : [1, 0, 0, 1],
      })
    } else if (kind === 'sound') Object.assign(track, { sampleRate: word(68), channels: word(72) })
    return track
  }

  select(track, isRaw) {
    return this.#m.alone(async () => { if (await this.#m.call('av_tracks_select', this.#p, track, isRaw ? 1 : 0) < 0) throw new MediaError('decoder', this.#m.problem()) })
  }
  seek(seconds) {
    return this.#m.alone(async () => { if (await this.#m.call('av_tracks_seek', this.#p, seconds) < 0) throw new MediaError('seek', `cannot seek in this file: ${this.#m.problem()}`) })
  }
  close() {
    return this.#m.alone((x) => { if (this.#p) x.av_tracks_close(this.#p); this.#p = 0; this.#m.removeFile(this.#file) })
  }

  /** What `use` makes of the next item, or null at the end. The item is a view of the memory of the module that ends with `use`. */
  next(use) {
    return this.#m.alone(async (x) => {
      const kind = await this.#m.call('av_tracks_next', this.#p)
      if (kind < 0) throw new MediaError('decoder', this.#m.problem())
      return kind ? use(this.#item(kind, x.av_tracks_item(this.#p))) : null
    })
  }
  #item(kind, p) {
    const v = this.#m.view(), word = (i) => v.getUint32(p + i, true), number = (i) => known(v.getFloat64(p + i, true))
    const time = number(0), duration = number(8), data = word(32)
    if (kind === 3) {
      const flags = word(40)
      return {
        time, duration, pts: number(16), dts: number(24), isKey: (flags & KEY) !== 0, isDiscard: (flags & DISCARD) !== 0, skipStart: word(44), skipEnd: word(48),
        setup: copyBytes(v, p + 52), data: new Uint8Array(v.buffer, data, word(36)),
      }
    }
    if (kind === 1) {
      const samples = word(60), size = word(36)
      return {
        kind: 'sound', time, duration, samples, sampleRate: word(68),
        channels: Array.from({ length: word(64) }, (_, i) => new Float32Array(v.buffer, data + i * size, samples)),
      }
    }
    return {
      kind: 'picture', time, duration, width: word(72), height: word(76), isKey: word(80) === 1, format: copyText(v, p + 84), color: color(v, p + 92), pixelAspect: ratio(v, p + 112),
      planes: [120, 136, 152, 168].filter((i) => word(i)).map((i) => {
        const [data, stride, rowSize, rows] = [0, 4, 8, 12].map((k) => word(i + k))
        return { data: new Uint8Array(v.buffer, data, stride * (rows - 1) + rowSize), stride, rowSize, rows }
      }),
    }
  }
  /** Damage up to now: packets that did not decode, and what ended the file before its time. */
  damage() {
    return this.#m.alone((x) => { const f = x.av_tracks_file(this.#p), v = this.#m.view(); return { packets: v.getUint32(f + 20, true), end: copyText(v, f + 32) || null } })
  }
}
