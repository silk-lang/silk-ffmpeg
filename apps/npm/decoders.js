// The two ways to frames: the decoder of the module, and that of the browser with the packets of the module. Both give the same times.
import { MediaError } from './errors.js'

/** A signal that several events raise and one loop waits for. */
class Bell {
  #isRung = false; #wake = null
  ring() { this.#isRung = true; this.#wake?.(); this.#wake = null }
  async wait() { if (!this.#isRung) await new Promise((done) => { this.#wake = done }); this.#isRung = false }
}

/** Memory that travels to the page and comes back when a picture is closed. */
export class Buffers {
  #free = []
  take(size) {
    const i = this.#free.findIndex((b) => b.byteLength === size)
    if (i >= 0) return this.#free.splice(i, 1)[0]
    this.#free.length = 0
    return new ArrayBuffer(size)
  }
  give(buffer) { if (this.#free.length < 8) this.#free.push(buffer) }
}

/** `item` with its bytes outside of the module, one plane behind the other. */
const takeOut = (item, buffers) => {
  if (item.kind === 'sound') {
    const data = new Float32Array(item.samples * item.channels.length)
    item.channels.forEach((c, i) => data.set(c, i * item.samples))
    return { ...item, channels: item.channels.length, data }
  }
  const data = new Uint8Array(buffers.take(item.planes.reduce((n, p) => n + p.stride * p.rows, 0)))
  let at = 0
  const planes = item.planes.map(({ data: from, stride, rowSize, rows }) => {
    data.set(from, at)
    at += stride * rows
    return { offset: at - stride * rows, stride, rowSize, rows }
  })
  return { ...item, planes, data }
}

export class OwnDecoder {
  name = 'own'
  #tracks; #buffers
  constructor(tracks, buffers) { this.#tracks = tracks; this.#buffers = buffers }
  static async open(tracks, track, buffers) { await tracks.select(track.index, false); return new OwnDecoder(tracks, buffers) }

  /** The next frame, null at the end, or undefined for one that `isWanted` refused: its bytes stay where they are. */
  next(isWanted) { return this.#tracks.next((item) => (isWanted(item) ? takeOut(item, this.#buffers) : undefined)) }
  seek(seconds) { return this.#tracks.seek(seconds) }
  stop() {}
  close() {}
}

// Codec strings and descriptions for WebCodecs, from what the container has of a stream.
const hex = (b) => Array.from(b, (n) => n.toString(16).padStart(2, '0')).join('')
const two = (n) => String(n).padStart(2, '0')

const h264 = (s) => {
  if (s?.length > 6 && s[0] === 1) return { codec: `avc1.${hex(s.subarray(1, 4))}`, description: s }
  // Start codes: the profile follows the header of the sequence.
  for (let i = 0; i + 6 < (s?.length ?? 0); i++) if (s[i] === 0 && s[i + 1] === 0 && s[i + 2] === 1 && (s[i + 3] & 31) === 7) return { codec: `avc1.${hex(s.subarray(i + 4, i + 7))}` }
  return null
}
const aac = (s) => {
  if (!(s?.length >= 2)) return null
  let type = s[0] >> 3
  if (type === 31) type = 32 + ((s[0] & 7) << 3 | s[1] >> 5)
  return { codec: `mp4a.40.${type}`, description: s }
}
const hevc = (s) => {
  if (!(s?.length > 22 && s[0] === 1)) return null
  let compatible = 0
  for (let i = 0; i < 32; i++) if (s[2 + (i >> 3)] >> (7 - (i & 7)) & 1) compatible += 2 ** i
  const constraints = [...s.subarray(6, 12)]
  while (constraints.length && constraints.at(-1) === 0) constraints.pop()
  const parts = [`${['', 'A', 'B', 'C'][s[1] >> 6]}${s[1] & 31}`, compatible.toString(16), `${s[1] & 32 ? 'H' : 'L'}${s[12]}`, ...constraints.map((n) => n.toString(16))]
  return { codec: `hvc1.${parts.join('.')}`, description: s }
}
const vp9 = (s, t) => ({ codec: `vp09.${two(Math.max(t.profile, 0))}.${two(t.level > 0 ? t.level : 10)}.${t.profile > 1 ? 10 : '08'}` })
const opus = (s) => (s?.length ? { codec: 'opus', description: s } : { codec: 'opus' })
const av1 = (s) => {
  if (!(s?.length >= 4)) return null
  const level = s[1] & 31, depth = s[2] & 64 ? (s[2] & 32 ? 12 : 10) : 8
  return { codec: `av01.${s[1] >> 5}.${two(level)}${s[2] & 128 ? 'H' : 'M'}.${two(depth)}` }
}
const CONFIGS = { h264, aac, opus, hevc, vp9, av1, vp8: () => ({ codec: 'vp8' }) }

const RGB = 0, UNKNOWN = 2, YCGCO = 8
/** Whether a file that does not say how it stores colours is taken for HD, and otherwise for television. The renderer guesses the same. */
export const isLikeHd = ({ width, height }) => height >= 720 || width >= 1280
/** Browsers guess in other ways, so they get told. */
const guess = (track) => (track.color.matrix !== UNKNOWN ? {} : {
  colorSpace: { matrix: isLikeHd(track) ? 'bt709' : 'smpte170m', primaries: 'bt709', transfer: 'bt709', fullRange: track.color.range === 2 },
})

/** What the decoder of the browser needs for a stream, or null when it has none. */
export const browserConfig = async (track, setup = track.setup) => {
  const base = CONFIGS[track.codec]?.(setup, track), isPicture = track.kind === 'picture'
  const Decoder = isPicture ? globalThis.VideoDecoder : globalThis.AudioDecoder
  if (!base || !Decoder) return null
  // Browsers show pictures of these as if they were YUV.
  if (isPicture && (track.color.matrix === RGB || track.color.matrix === YCGCO)) return null
  const config = isPicture ? { ...base, codedWidth: track.width, codedHeight: track.height, ...guess(track) } : { ...base, sampleRate: track.sampleRate, numberOfChannels: track.channels }
  try { return (await Decoder.isConfigSupported(config)).supported ? config : null } catch { return null }
}

const MOST_QUEUED = 4, MOST_DECODED = 2

/** The decoder of the browser. An error of `next` with the code `browser` is one that the decoder of the module may not have. */
export class BrowserDecoder {
  name = 'webcodecs'
  #tracks; #track; #config; #decoder; #made = []; #waiting = new Map(); #bell = new Bell(); #isEnd = false; #isFlushed = false; #isStopped = false; #error = null
  #times; #last = null; #turn = 0; #stamp = 0

  static async open(tracks, track, config) {
    await tracks.select(track.index, true)
    const d = new BrowserDecoder()
    d.#tracks = tracks; d.#track = track; d.#config = config
    d.#times = track.kind === 'sound' ? new SoundTimes(track.unit) : null
    d.#start()
    return d
  }
  #start() {
    const turn = ++this.#turn, Decoder = this.#track.kind === 'picture' ? VideoDecoder : AudioDecoder
    this.#decoder = new Decoder({
      output: (frame) => { if (turn === this.#turn) { this.#made.push(frame); this.#bell.ring() } else frame.close() },
      error: (e) => { if (turn === this.#turn) this.#fail(e) },
    })
    this.#decoder.ondequeue = () => this.#bell.ring()
    try { this.#decoder.configure(this.#config) } catch (e) { this.#fail(e) }
  }
  #fail(e) { this.#error ??= new MediaError('browser', `the decoder of the browser stopped: ${e.message}`); this.#bell.ring() }

  async next(isWanted) {
    while (true) {
      if (this.#isStopped) return undefined
      // Frames that are finished do not depend on what broke behind them.
      if (this.#made.length) {
        const item = this.#take(this.#made.shift(), isWanted)
        if (item !== null) return item
        continue
      }
      if (this.#error) throw this.#error
      if (this.#isFlushed) return null
      if (!this.#isEnd && this.#decoder.decodeQueueSize < MOST_QUEUED && this.#made.length < MOST_DECODED) await this.#feed()
      else await this.#bell.wait()
    }
  }

  async #feed() {
    const chunk = await this.#tracks.next((k) => {
      // The times that the browser hands through are in microseconds, and here only a name for the packet.
      let stamp = k.time === null ? this.#stamp + 1 : Math.round(k.time * 1e6)
      while (this.#waiting.has(stamp)) stamp++
      this.#stamp = stamp
      const { data, setup, ...rest } = k
      this.#waiting.set(stamp, rest)
      const init = { type: k.isKey ? 'key' : 'delta', timestamp: stamp, data }
      return { setup, data: this.#track.kind === 'picture' ? new EncodedVideoChunk(init) : new EncodedAudioChunk(init) }
    })
    if (this.#isStopped || this.#error) return
    try {
      if (!chunk) {
        this.#isEnd = true
        const turn = this.#turn
        this.#decoder.flush().then(() => { if (turn === this.#turn) { this.#isFlushed = true; this.#bell.ring() } }, (e) => { if (turn === this.#turn) this.#fail(e) })
        return
      }
      if (chunk.setup) {
        await this.#decoder.flush()
        const config = await browserConfig(this.#track, chunk.setup)
        if (!config) throw new Error('it cannot decode what the stream changes to')
        this.#config = config
        this.#decoder.configure(config)
      }
      this.#decoder.decode(chunk.data)
    } catch (e) { this.#fail(e) }
  }

  /** The packet of a frame, from the time that the browser gave back. */
  #packetOf(frame) {
    let stamp = frame.timestamp
    if (!this.#waiting.has(stamp)) {
      let best = null
      for (const s of this.#waiting.keys()) if (best === null || Math.abs(s - stamp) < Math.abs(best - stamp)) best = s
      stamp = best !== null && Math.abs(best - stamp) < 5000 ? best : null
    }
    if (stamp === null) return { time: null, pts: null, duration: 0, isKey: false, isDiscard: false, skipStart: 0, skipEnd: 0 }
    const packet = this.#waiting.get(stamp)
    // Packets that gave no frame do not stay for ever.
    if (this.#waiting.size > 64) for (const s of this.#waiting.keys()) { if (s === stamp || this.#waiting.size <= 64) break; this.#waiting.delete(s) }
    this.#waiting.delete(stamp)
    return packet
  }

  #take(frame, isWanted) {
    const packet = this.#packetOf(frame)
    try {
      if (this.#track.kind === 'sound') {
        const part = this.#times.place(packet, frame.numberOfFrames, frame.sampleRate)
        if (!part) return null
        const item = { kind: 'sound', time: part.time, duration: part.samples / frame.sampleRate, samples: part.samples, sampleRate: frame.sampleRate, channels: frame.numberOfChannels }
        if (!isWanted(item)) return undefined
        item.data = new Float32Array(part.samples * item.channels)
        for (let c = 0; c < item.channels; c++) {
          frame.copyTo(item.data.subarray(c * part.samples, (c + 1) * part.samples), { planeIndex: c, format: 'f32-planar', frameOffset: part.from, frameCount: part.samples })
        }
        return item
      }
      if (packet.isDiscard) return null
      const time = packet.time ?? (this.#last ? this.#last.time + this.#last.duration : 0)
      this.#last = { time, duration: packet.duration }
      const item = {
        kind: 'picture', time, duration: packet.duration, width: frame.visibleRect.width, height: frame.visibleRect.height, isKey: packet.isKey,
        pixelAspect: this.#track.pixelAspect, format: null, color: this.#track.color, frame,
      }
      if (!isWanted(item)) return undefined
      frame = null
      return item
    } finally { frame?.close() }
  }

  #forget() {
    for (const f of this.#made) f.close()
    this.#made = []; this.#waiting.clear(); this.#isEnd = this.#isFlushed = this.#isStopped = false; this.#error = this.#last = null
    this.#times?.forget()
  }
  async seek(seconds) {
    this.#turn++
    if (this.#decoder.state !== 'closed') this.#decoder.close()
    this.#forget()
    await this.#tracks.seek(seconds)
    this.#start()
  }
  /** Ends a `next` that waits. */
  stop() { this.#isStopped = true; this.#bell.ring() }
  close() {
    this.stop()
    this.#turn++
    if (this.#decoder.state !== 'closed') this.#decoder.close()
    for (const f of this.#made) f.close()
    this.#made = []
  }
}

// The times of sound, for packets that somebody else decoded: `skipSamples` of packages/core/codec/src/decoding.silk and `DecodedTimes.sound` of
// packages/media/src/decoded_times.silk, which are `discard_samples` of libavcodec/decode.c and `audio_ts_process` of fftools/ffmpeg_dec.c.
// `browser_test.mjs` compares both. Times are BigInt, since products of them do not fit in a number.
const abs = (n) => (n < 0n ? -n : n)
const rescale = (a, b, c, how) => {
  const p = a * b, q = p / c, rest = p % c
  if (how === 'near') return a < 0n ? -((abs(p) + c / 2n) / c) : (p + c / 2n) / c
  if (rest === 0n) return q
  return how === 'down' ? (p < 0n ? q - 1n : q) : p < 0n ? q : q + 1n
}
const change = (t, from, to, how = 'near') => rescale(t, from[0] * to[1], to[0] * from[1], how)
const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a }

export class SoundTimes {
  #unit; #skip = 0; #last = null; #duration = 0n; #lastUnit = [1n, 1n]; #rate = 0; #rest = null
  constructor(unit) { this.#unit = unit.map(BigInt) }
  forget() { this.#skip = 0; this.#last = null; this.#duration = 0n; this.#rest = null }

  /** Which samples of a decoded packet are sound, and when they start in seconds. Null when none is. */
  place(packet, all, sampleRate) {
    let samples = all, pts = packet.pts === null ? null : BigInt(packet.pts), from = 0
    if (packet.skipStart) this.#skip = packet.skipStart
    if (packet.isDiscard) { this.#skip = Math.max(this.#skip - samples, 0); return null }
    if (this.#skip) {
      if (samples <= this.#skip) { this.#skip -= samples; return null }
      from = this.#skip
      samples -= from
      this.#skip = 0
      if (pts !== null) pts += change(BigInt(from), [1n, BigInt(sampleRate)], this.#unit)
    }
    if (packet.skipEnd && packet.skipEnd <= all) {
      if (packet.skipEnd >= samples) return null
      samples -= packet.skipEnd
    }
    return { from, samples, time: this.#time(pts, samples, sampleRate) }
  }

  #unitFor(rate) {
    if (rate === this.#rate) return this.#lastUnit
    const before = this.#lastUnit[1], r = BigInt(rate), part = gcd(before, r)
    let unit = before / part >= 0x7FFFFFFFn / r ? [1n, 28224000n] : [1n, before / part * r]
    if (this.#unit[0] === 1n && this.#unit[1] > unit[1] && this.#unit[1] % unit[1] === 0n) unit = this.#unit
    if (this.#last !== null) this.#last = change(this.#last, this.#lastUnit, unit)
    this.#duration = change(this.#duration, this.#lastUnit, unit)
    this.#rate = rate
    return (this.#lastUnit = unit)
  }
  #time(given, samples, rate) {
    const unit = this.#unitFor(rate), ofSamples = [1n, BigInt(rate)], wanted = this.#last === null ? 0n : this.#last + this.#duration
    let pts = given, from = this.#unit
    if (pts === null) { pts = wanted; from = unit } else if (this.#last !== null && pts > change(wanted, unit, from, 'up')) this.#rest = null
    pts = this.#delta(from, pts, unit, BigInt(samples))
    this.#last = pts
    this.#duration = change(BigInt(samples), ofSamples, unit)
    return Number(change(pts, unit, ofSamples)) / rate
  }
  /** `av_rescale_delta` with the same unit for the samples and the result. */
  #delta(from, time, unit, duration) {
    if (this.#rest !== null && duration !== 0n && from[0] * unit[1] > unit[0] * from[1]) {
      const a = change(2n * time - 1n, from, unit, 'down') >> 1n, b = (change(2n * time + 1n, from, unit, 'up') + 1n) >> 1n, last = this.#rest
      if (last >= 2n * a - b && last <= 2n * b - a) {
        const now = last < a ? a : last > b ? b : last
        this.#rest = now + duration
        return now
      }
    }
    const at = change(time, from, unit)
    this.#rest = at + duration
    return at
  }
}
