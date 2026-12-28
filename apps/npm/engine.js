// What runs in the worker: one file, and for each of pictures and sound a loop that decodes as far as the page asks. `index.js` is the other half.
import { browserConfig, BrowserDecoder, Buffers, OwnDecoder } from './decoders.js'
import { MediaError, pack } from './errors.js'
import { fromBlob, fromBytes, fromPage, fromUrl, fromUrlSync } from './source.js'
import { canSuspend, Instance, Tracks } from './tracks.js'

/** Lets messages of the page in. A timer would wait for some milliseconds. */
const pause = globalThis.setImmediate
  ? () => new Promise((done) => setImmediate(done))
  : (() => {
    const waiting = [], c = new MessageChannel()
    c.port1.onmessage = () => waiting.shift()()
    return () => new Promise((done) => { waiting.push(done); c.port2.postMessage(0) })
  })()

// How much is read in front of a place in the sound, so that the decoder is warm there, and how often a picture is shown that comes too late.
const WARM = 0.25, LATE_SHOWN = 0.25

/** Pictures or sound of the file. */
class Channel {
  #engine; #kind; #tracks; #track; #decoder; #credits = 0; #turn = 0; #running = null; #moving = null; #target = null; #held = null; #next = null; #isEnd = false
  /** Where what the page has got ends: the start of the last picture, or the end of the last sound. */
  #given = null; #behind = null; #shown = -Infinity;

  constructor(engine, kind, tracks, track) { this.#engine = engine; this.#kind = kind; this.#tracks = tracks; this.#track = track }

  /** Chooses the decoder. `wanted` is `auto`, `webcodecs` or `own`. */
  async start(wanted) {
    this.wanted = wanted
    const config = wanted === 'own' ? null : await browserConfig(this.#track)
    if (config) this.#decoder = await BrowserDecoder.open(this.#tracks, this.#track, config)
    else {
      if (wanted === 'webcodecs' || !this.#track.canDecode) throw unsupported(this.#track, wanted)
      this.#decoder = await OwnDecoder.open(this.#tracks, this.#track, this.#engine.buffers)
    }
    return this.#decoder.name
  }

  more(n) { this.#credits += n; this.#run() }

  #run() {
    if (this.#running || this.#isEnd || !this.#credits) return
    this.#running = this.#loop(this.#turn).catch((e) => { this.#isEnd = true; this.#engine.post({ failed: this.#kind, error: pack(e) }) })
      .finally(() => { this.#running = null; if (!this.#engine.isClosed) this.#run() })
  }
  async #loop(turn) {
    while (this.#credits && turn === this.#turn && !this.#engine.isClosed) {
      const item = await this.#item(turn)
      if (turn !== this.#turn || this.#engine.isClosed) return drop(item, this.#engine.buffers)
      if (item === undefined) continue
      if (!item) {
        this.#isEnd = true
        return this.#engine.post({ end: this.#kind, damage: await this.#tracks.damage() })
      }
      this.#credits--
      this.#given = this.#kind === 'picture' ? item.time : item.time + item.duration
      this.#engine.post({ item }, [item.frame ?? item.data.buffer])
      await pause()
    }
  }

  /** The next frame for the page, null at the end, or undefined for one that it does not want. */
  async #item(turn) {
    if (this.#next) { const n = this.#next; this.#next = null; return n }
    let item
    try { item = await this.#decoder.next((i) => this.#isWanted(i)) } catch (e) {
      if (e.code !== 'browser' || this.wanted === 'webcodecs' || !this.#track.canDecode) throw e
      if (turn !== this.#turn) return undefined
      await this.#change(e)
      return undefined
    }
    if (item === undefined) { await pause(); return undefined }
    if (this.#target === null) return item
    // After a seek: the picture that is on the screen at that time, which starts before it, or else the first one behind it.
    const held = this.#held
    this.#held = null
    if (item && this.#kind === 'picture' && item.time <= this.#target) {
      drop(held, this.#engine.buffers)
      this.#held = item
      await pause()
      return undefined
    }
    this.#target = null
    if (!held) return item
    this.#next = item
    return held
  }

  #isWanted(item) {
    const end = item.time + item.duration
    if (this.#kind === 'sound') {
      if (this.#target !== null && end <= this.#target) return false
      if (this.#behind !== null && (item.time + end) / 2 < this.#behind) return false
      this.#behind = null
      return true
    }
    if (this.#behind !== null && item.time <= this.#behind) return false
    this.#behind = null
    const now = this.#engine.now()
    if (now === null || this.#target !== null || end >= now) return true
    if (item.time - this.#shown >= LATE_SHOWN || item.time < this.#shown) { this.#shown = item.time; return true }
    return false
  }

  /** From the decoder of the browser to that of the module, in the middle of the stream. */
  async #change(reason) {
    this.#decoder.close()
    this.#decoder = await OwnDecoder.open(this.#tracks, this.#track, this.#engine.buffers)
    // From the start when the page has nothing yet, for the first packets of a file say more than those behind a seek.
    const place = this.#target ?? this.#given
    // What the page has already does not come again.
    this.#behind = this.#given
    if (place !== null) await this.#go(place)
    else {
      const { source, instance } = this.#tracks
      const again = await Tracks.open(instance, source)
      await this.#tracks.close()
      this.#tracks = again
      this.#decoder = await OwnDecoder.open(again, this.#track, this.#engine.buffers)
    }
    this.#engine.post({ changed: this.#kind, decoder: 'own', error: pack(reason) })
  }
  #go(seconds) { return this.#decoder.seek(this.#kind === 'sound' ? seconds - WARM : seconds) }

  /** False when another call came behind this one. */
  seek(seconds, isExact) {
    const turn = ++this.#turn, before = this.#moving
    this.#credits = 0
    this.#decoder.stop()
    const moving = (async () => {
      await before?.catch(() => {})
      await this.#running
      // Only the last of several places counts.
      if (turn !== this.#turn) return false
      drop(this.#held, this.#engine.buffers); drop(this.#next, this.#engine.buffers)
      this.#held = this.#next = this.#given = this.#behind = null
      this.#target = isExact || this.#kind === 'sound' ? seconds : null
      this.#shown = -Infinity
      await this.#go(seconds)
      this.#isEnd = false
      return turn === this.#turn
    })()
    this.#moving = moving
    return moving
  }
  async close() { this.#turn = -1; this.#decoder?.close(); await this.#running; await this.#moving?.catch(() => {}); drop(this.#held); drop(this.#next) }
}

const drop = (item, buffers) => { if (item?.frame) item.frame.close(); else if (item?.kind === 'picture') buffers?.give(item.data.buffer) }

const NAMES = { h264: 'H.264', hevc: 'HEVC', vvc: 'VVC', vp8: 'VP8', vp9: 'VP9', av1: 'AV1', mpeg4: 'MPEG-4', aac: 'AAC', mp3: 'MP3', ac3: 'AC-3', eac3: 'E-AC-3', opus: 'Opus', flac: 'FLAC', alac: 'ALAC' }
const unsupported = (track, wanted) => {
  const name = NAMES[track.codec] ?? (track.codec === 'none' ? 'this kind of stream' : track.codec)
  return new MediaError('unsupported', wanted === 'webcodecs' && track.canDecode ? `WebCodecs of this browser does not decode this ${name}` : `neither the module nor this browser decodes ${name}`)
}

export class Engine {
  isClosed = false
  buffers = new Buffers()
  #port; #channels = {}; #answers = new Map(); #clock = null; #abort = new AbortController(); #instance; #source; #all = []

  /** `source` is for an engine in the thread of its user, where nothing has to travel. */
  constructor(port, source) {
    this.#port = port
    this.#source = source
    port.onmessage = (e) => this.#message(e.data)
  }
  post(message, transfer) { if (!this.isClosed) this.#port.postMessage(message, transfer) }

  /** The time of the file that is heard now, or null when nobody plays. */
  now() { return this.#clock && this.#clock.media + (performance.timeOrigin + performance.now() - this.#clock.at) / 1000 * this.#clock.rate }

  async #message(m) {
    if (m.open) return this.#open(m.open).catch((e) => this.post({ refused: pack(e) }))
    if (m.more) return this.#channels[m.more]?.more(m.count)
    if (m.seek !== undefined) {
      try {
        await Promise.all(m.kinds.map(async (k) => { const c = this.#channels[k]; if (c && await c.seek(m.seek, m.isExact)) this.post({ arrived: m.id, kind: k }) }))
        this.post({ sought: m.id })
      } catch (e) { this.post({ sought: m.id, error: pack(e) }) }
    } else if (m.recycle) this.buffers.give(m.recycle)
    else if (m.clock !== undefined) this.#clock = m.clock
    else if (m.answer) {
      const a = this.#answers.get(m.answer)
      this.#answers.delete(m.answer)
      if (m.error === undefined) a?.done(m.bytes); else a?.failed(new MediaError('source', m.error))
    } else if (m.close) await this.#close()
  }

  async #open({ source = this.#source, module, decoder, tracks }) {
    let from
    if (source.bytes) from = fromBytes(source.bytes)
    else if (source.blob) from = fromBlob(source.blob)
    else if (source.url) from = canSuspend || !globalThis.XMLHttpRequest ? await fromUrl(source.url, source, this.#abort.signal) : fromUrlSync(source.url, source)
    else from = fromPage(source.size, (m) => this.post(m), this.#answers, canSuspend)
    // Without JSPI and outside of a worker the module cannot wait for a piece.
    if (from.isAsync && !canSuspend) from = fromBytes(await from.whole())
    this.#instance = await Instance.create(module, from.isAsync)
    const first = await Tracks.open(this.#instance, from)
    this.#all.push(first)
    const { file, ...best } = await first.describe()
    const chosen = {}, problems = {}
    for (const kind of ['picture', 'sound']) {
      if (tracks[kind] === false) continue
      const usable = (t) => t.kind === kind && !t.isCover
      let i = tracks[kind] ?? best[kind]
      if (i < 0) i = file.tracks.findIndex(usable)
      if (i < 0) continue
      const track = file.tracks[i]
      if (track?.kind !== kind) throw new MediaError('argument', `track ${i} has no ${kind}`)
      const t = this.#all.length === 1 && !Object.keys(chosen).length ? first : await Tracks.open(this.#instance, from)
      if (t !== first) this.#all.push(t)
      const c = new Channel(this, kind, t, track)
      try {
        const name = await c.start(typeof decoder === 'string' ? decoder : decoder[kind] ?? 'auto')
        this.#channels[kind] = c
        chosen[kind] = { index: i, decoder: name }
      } catch (e) {
        // A file whose sound cannot be decoded still has pictures.
        problems[kind] = pack(e)
        if (t !== first) { this.#all.pop(); await t.close() }
      }
    }
    if (!Object.keys(chosen).length && Object.keys(problems).length) {
      const [e] = Object.values(problems)
      throw Object.assign(new MediaError(e.code, Object.values(problems).map((p) => p.message).join('; ')))
    }
    this.post({ opened: { file, chosen, problems } })
  }

  async #close() {
    this.isClosed = true
    this.#abort.abort()
    for (const a of this.#answers.values()) a.failed(new MediaError('closed', 'the file is closed'))
    await Promise.all(Object.values(this.#channels).map((c) => c.close().catch(() => {})))
    this.#port.postMessage({ closed: true })
    this.#port.onmessage = null
    this.#port.close?.()
  }
}
