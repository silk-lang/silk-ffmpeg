// Plays a file on a canvas, with sound. The clock of the sound leads, and pictures that come too late are left out.
import { MediaError } from './errors.js'
import { open as openMedia } from './index.js'
import { Renderer } from './render.js'

export { MediaError, Renderer }

const AHEAD = 1, FADE = 0.02, STALL = 0.5

/** The clock when a file has no sound, with the same few methods as an AudioContext. */
class Timer {
  #time = 0; #since = null
  state = 'suspended'; outputLatency = 0
  get currentTime() { return this.#time + (this.#since === null ? 0 : (performance.now() - this.#since) / 1000) }
  async resume() { if (this.#since === null) this.#since = performance.now(); this.state = 'running' }
  async suspend() { this.#time = this.currentTime; this.#since = null; this.state = 'suspended' }
  async close() { await this.suspend() }
}

const HALF = Math.SQRT1_2
/** Channels in the order that speakers of a page have (left, right, centre, low, left behind, right behind), from the usual order of FFmpeg. */
const forSpeakers = (c) => {
  if ([1, 2, 6].includes(c.length)) return c
  const mix = (a, b, k) => a.map((v, i) => v + k * b[i]), none = () => new Float32Array(c[0].length)
  if (c.length === 3) return [c[0], c[1], c[2], none(), none(), none()]
  if (c.length === 4) { const back = c[3].map((v) => v * HALF); return [c[0], c[1], c[2], none(), back, back] }
  if (c.length === 5) return [c[0], c[1], c[2], none(), c[3], c[4]]
  if (c.length === 7) return [c[0], c[1], c[2], c[3], mix(c[5], c[4], HALF), mix(c[6], c[4], HALF)]
  if (c.length === 8) return [c[0], c[1], c[2], c[3], mix(c[4], c[6], HALF), mix(c[5], c[7], HALF)]
  return [c[0], c[1]]
}

export class Player extends EventTarget {
  #canvas; #renderer = null; #media = null; #turn = 0; #opening = null
  #clock = null; #gain = null; #volume = 1; #isMuted = false; #nodes = new Set()
  /** `media` seconds of the file are heard at `at` seconds of the clock. Null while the file is not under way. */
  #base = null; #place = 0
  #pictures = []; #pictureTurn = 0; #hasPictureEnd = true; #shownEnd = 0; #emptySince = null; #lastJump = 0
  #hasSoundEnd = true; #soundEnd = 0; #wake = null
  #wants = false; #state = 'empty'; #error = null; #frame = 0; #timer = 0; #lastTime = 0; #lastClock = 0
  /** Pictures that were shown, and those that came too late. */
  shown = 0; late = 0

  constructor(canvas) {
    super()
    this.#canvas = canvas
    document.addEventListener('visibilitychange', this.#seen)
  }

  get media() { return this.#media }
  get state() { return this.#state }
  get error() { return this.#error }
  get paused() { return !this.#wants }
  get duration() { return this.#media?.duration ?? 0 }
  /** Seconds from the start of the file, also when its times do not start at 0. */
  get currentTime() { return Math.max(0, this.#now() - (this.#media?.start ?? 0)) }
  get renderer() { return this.#renderer?.name ?? null }
  get volume() { return this.#volume }
  set volume(v) { this.#volume = Math.min(1, Math.max(0, Number(v) || 0)); this.#setGain() }
  get muted() { return this.#isMuted }
  set muted(v) { this.#isMuted = Boolean(v); this.#setGain() }
  #setGain() { this.#gain?.gain.setTargetAtTime(this.#isMuted ? 0 : this.#volume ** 2, this.#clock.currentTime, FADE); this.#tell('volume') }

  #tell(name) { this.dispatchEvent(new Event(name)) }
  #become(state) { if (state !== this.#state) { this.#state = state; this.#tell('state') } }
  #fail(e) {
    if (e?.code === 'closed') return
    this.#error = e instanceof Error ? e : new MediaError('internal', String(e))
    this.#wants = false
    this.#clock?.suspend()
    this.#become('failed')
  }

  /** Opens a file and shows its first picture. The options are those of `open` of the package. */
  async open(source, options = {}) {
    await this.#leave()
    const turn = this.#turn
    this.#become('loading')
    this.#opening = new AbortController()
    let media
    try { media = await openMedia(source, { ...options, ahead: { picture: 3, sound: 48, ...options.ahead }, signal: this.#opening.signal }) } catch (e) {
      if (turn === this.#turn) this.#fail(e)
      throw e
    }
    if (turn !== this.#turn) { media.close(); throw new MediaError('closed', 'another file was opened') }
    this.#media = media
    media.addEventListener('decoder', () => this.#tell('decoder'))
    try {
      if (media.picture) this.#renderer ??= new Renderer(this.#canvas)
      this.#place = media.start
      this.#tell('open')
      await this.#begin(null)
    } catch (e) { this.#fail(e); throw e }
    return media
  }

  /** Browsers let a page make sound only after a click or a key. Before that the file stays paused, and the answer is false. */
  async play() {
    if (!this.#media) return false
    const isAtEnd = this.#state === 'ended' || (this.duration > 0 && this.currentTime >= this.duration), isAgain = isAtEnd || this.#state === 'failed'
    this.#wants = true
    this.#makeClock()
    const clock = this.#clock
    if (!isAgain) this.#go()
    if (clock.state !== 'running') {
      await Promise.race([clock.resume().catch(() => {}), new Promise((done) => setTimeout(done, 300))])
      if (clock !== this.#clock || !this.#wants) return false
      if (clock.state !== 'running' && navigator.userActivation?.hasBeenActive !== true) { this.pause(); return false }
    }
    if (isAgain) await this.seek(isAtEnd ? 0 : this.currentTime)
    else this.#go()
    return true
  }
  pause() {
    this.#wants = false
    this.#place = this.#now()
    this.#clock?.suspend()
    this.#media?.setClock(null)
    if (this.#state === 'playing' || this.#state === 'waiting') this.#become('paused')
  }

  /** Goes to `seconds` from the start of the file and shows the picture that is there. */
  async seek(seconds) {
    const media = this.#media
    if (!media) return
    const end = this.duration ? Math.max(0, this.duration) : Infinity
    this.#place = media.start + Math.min(Math.max(0, seconds), end)
    this.#error = null
    this.#tell('time')
    await this.#begin(this.#place)
  }

  // From one place to the next ---------------------------------------------------------------------------------------------------------
  #silence() { for (const n of this.#nodes) { n.onended = null; n.stop(); n.disconnect() } this.#nodes.clear() }
  #reset() {
    this.#turn++; this.#pictureTurn++
    this.#base = null
    this.#silence()
    for (const p of this.#pictures.splice(0)) p.close()
    this.#wake?.()
    this.#emptySince = null
  }

  /** Starts to read, after a seek to `place` unless it is null, and shows the first picture. */
  async #begin(place) {
    this.#reset()
    const turn = this.#turn, media = this.#media
    media.setClock(null)
    this.#hasPictureEnd = !media.picture; this.#hasSoundEnd = !media.sound
    this.#shownEnd = this.#soundEnd = this.#place
    if (this.#state !== 'loading') this.#become(this.#wants ? 'waiting' : 'seeking')
    try {
      if (place !== null) await media.seek(place)
      if (turn !== this.#turn) return
      const first = this.#nextPicture(this.#pictureTurn)
      this.#pumpSound(turn)
      await first
      if (turn !== this.#turn) return
      this.#pumpPictures(this.#pictureTurn)
      if (this.#pictures.length) this.#show(this.#pictures.shift())
      this.#become(this.#wants ? 'waiting' : 'paused')
      this.#go()
    } catch (e) { if (turn === this.#turn) { this.#fail(e); throw e } }
  }

  /** Plays when the page wants it and there is something to play. */
  #go() {
    if (this.#wants && this.#state !== 'loading' && this.#state !== 'failed') this.#become(this.#base && this.#clock.state === 'running' ? 'playing' : 'waiting')
    this.#tick()
  }

  #makeClock() {
    if (this.#clock) return
    const { sound } = this.#media
    if (!sound) { this.#clock = new Timer(); return }
    // At the rate of the file nothing has to be made to fit another one.
    try { this.#clock = new AudioContext({ sampleRate: sound.sampleRate, latencyHint: 'playback' }) } catch { this.#clock = new AudioContext({ latencyHint: 'playback' }) }
    this.#gain = this.#clock.createGain()
    this.#gain.gain.value = this.#isMuted ? 0 : this.#volume ** 2
    this.#gain.connect(this.#clock.destination)
    this.#clock.onstatechange = () => this.#go()
    this.#wake?.()
  }

  /** The time of the file that is heard now. */
  #now() {
    if (!this.#base || !this.#wants) return this.#place
    const t = this.#base.media + this.#clock.currentTime - (this.#clock.outputLatency || this.#clock.baseLatency || 0) - this.#base.at
    // Where the sound is late, time waits for it.
    this.#place = Math.max(this.#place, this.#hasSoundEnd ? t : Math.min(t, this.#soundEnd))
    return this.#place
  }

  // Sound ------------------------------------------------------------------------------------------------------------------------------
  async #pumpSound(turn) {
    try {
      while (turn === this.#turn && this.#media.sound) {
        const s = await this.#media.nextSound()
        if (turn !== this.#turn) return
        if (!s) break
        // Without a clock nothing is heard yet, and a second of sound in front is enough.
        while (turn === this.#turn && (!this.#clock || !this.#gain || (this.#base && this.#base.at + s.time - this.#base.media > this.#clock.currentTime + AHEAD))) await this.#rest()
        if (turn !== this.#turn) return
        this.#speak(s)
      }
      if (turn === this.#turn) { this.#hasSoundEnd = true; this.#go() }
    } catch (e) { if (turn === this.#turn) this.#fail(e) }
  }
  /** Until something changes, or some time later. Timers of pages in the background run once a second. */
  #rest() { return new Promise((done) => { const t = this.#clock ? setTimeout(done, 200) : 0; this.#wake = () => { clearTimeout(t); done() } }) }

  #speak(s) {
    const c = this.#clock, rate = s.sampleRate, soon = c.currentTime + 0.05
    if (!this.#base) this.#base = { media: Math.max(this.#place, Math.min(s.time, this.#place + STALL)), at: soon }
    let at = this.#base.at + s.time - this.#base.media, from = 0
    // The sound of a seek starts in the middle of its first piece.
    if (s.time < this.#base.media) { from = this.#base.media - s.time; at = this.#base.at }
    if (from >= s.duration) return
    if (at < c.currentTime) { this.#base.at += soon - at; at = soon }
    const speakers = forSpeakers(s.channels), b = c.createBuffer(speakers.length, s.samples, rate)
    speakers.forEach((d, i) => b.copyToChannel(d, i))
    const node = c.createBufferSource()
    node.buffer = b
    node.connect(this.#gain)
    // Whole samples, so that pieces meet without a gap.
    node.start(Math.round(at * c.sampleRate) / c.sampleRate, from)
    node.onended = () => { node.disconnect(); this.#nodes.delete(node); if (this.#nodes.size < 20) this.#wake?.() }
    this.#nodes.add(node)
    this.#soundEnd = s.time + s.duration
    if (this.#state === 'waiting') this.#go()
  }

  // Pictures ---------------------------------------------------------------------------------------------------------------------------
  async #nextPicture(turn) {
    if (!this.#media.picture) return false
    const p = await this.#media.nextPicture()
    if (turn !== this.#pictureTurn) { p?.close(); return false }
    if (!p) { this.#hasPictureEnd = true; return false }
    if (p.format && !p.frame && this.#renderer.name === 'WebGL' && !Renderer.canShow(p.format)) { p.close(); throw new MediaError('unsupported', `pictures of the format ${p.format} cannot be shown`) }
    this.#pictures.push(p)
    return true
  }
  async #pumpPictures(turn) {
    try {
      while (turn === this.#pictureTurn && !this.#hasPictureEnd) {
        if (this.#pictures.length >= 2) { await new Promise((done) => { this.#more = done }); continue }
        await this.#nextPicture(turn)
      }
    } catch (e) { if (turn === this.#pictureTurn) this.#fail(e) }
  }
  #more = null

  #show(p) {
    this.#shownEnd = p.time + p.duration
    try { this.#renderer.draw(p, this.#media.picture.matrix) } catch (e) { return this.#fail(e) }
    this.shown++
  }

  #seen = () => { if (!document.hidden) this.#tick() }
  #tick = () => {
    cancelAnimationFrame(this.#frame); clearTimeout(this.#timer)
    if (!this.#media || !this.#wants || !this.#clock) return
    if (document.hidden) this.#timer = setTimeout(this.#tick, 250); else this.#frame = requestAnimationFrame(this.#tick)
    if (this.#state === 'loading' || this.#state === 'failed') return
    // Without sound, or behind its end, it starts with the first picture.
    if (!this.#base && this.#hasSoundEnd) this.#base = { media: this.#place, at: this.#clock.currentTime }
    if (!this.#base) return
    const now = this.#now(), all = this.#pictures
    this.#become(this.#clock.state !== 'running' || (!this.#hasSoundEnd && now >= this.#soundEnd) ? 'waiting' : 'playing')

    let due = null
    while (all.length && all[0].time <= now) { if (due) { due.close(); this.late++ } due = all.shift() }
    if (due) this.#show(due)
    if (all.length < 2) { this.#more?.(); this.#more = null }
    if (this.#media.picture && !this.#hasPictureEnd) this.#follow(now, all)

    const t = performance.now()
    if (t - this.#lastClock > 500) { this.#lastClock = t; this.#media.setClock(this.#clock.state === 'running' ? now : null) }
    if (t - this.#lastTime > 200) { this.#lastTime = t; this.#tell('time') }
    if (this.#hasPictureEnd && this.#hasSoundEnd && !all.length && now >= Math.max(this.#shownEnd, this.#soundEnd)) {
      this.pause()
      // The length that the container gives is a little more than what there is to hear or see.
      if (Math.abs(this.duration - this.currentTime) < 0.5) this.#place = this.#media.start + this.duration
      this.#become('ended')
      this.#tell('time')
    }
  }

  /** What happens when pictures do not keep up. */
  #follow(now, all) {
    const t = performance.now()
    if (all.length) {
      // Without sound nobody notices when time waits for bytes that are on their way.
      if (this.#emptySince !== null && !this.#media.sound && t - this.#emptySince > STALL * 1000 && all[0].time < now) this.#rebase(all[0].time)
      this.#emptySince = null
    } else this.#emptySince ??= t
    const behind = now - this.#shownEnd
    if (behind < 2 || document.hidden || t < this.#lastJump) return
    // Too far behind, after a time in the background or with a slow decoder.
    this.#jump(now)
  }
  #rebase(media) { this.#place = media; this.#base = { media, at: this.#clock.currentTime } }
  /** On from the last key frame before `now`, or from one that comes soon when that is not further than the pictures are already. */
  async #jump(now) {
    const turn = ++this.#pictureTurn, before = this.#shownEnd
    this.#lastJump = performance.now() + 5000
    for (const p of this.#pictures.splice(0)) p.close()
    this.#more?.(); this.#more = null
    try {
      for (const ahead of [0, 5, 10]) {
        for (const p of this.#pictures.splice(0)) p.close()
        await this.#media.seek(now + ahead, { exact: false, only: 'picture' })
        if (turn !== this.#pictureTurn) return
        this.#hasPictureEnd = false
        await this.#nextPicture(turn)
        if (turn !== this.#pictureTurn) return
        if (this.#pictures[0]?.time > before) break
      }
      if (!(this.#pictures[0]?.time > before)) this.#lastJump += 20000
      this.#pumpPictures(turn)
    } catch (e) { if (turn === this.#pictureTurn) this.#fail(e) }
  }

  async #leave() {
    this.#opening?.abort(new MediaError('closed', 'another file was opened'))
    this.#reset()
    this.#wants = false; this.#error = null
    cancelAnimationFrame(this.#frame); clearTimeout(this.#timer)
    const media = this.#media, clock = this.#clock
    this.#media = this.#clock = this.#gain = null
    this.#place = 0; this.shown = this.late = 0
    if (clock) { clock.onstatechange = null; await clock.close().catch(() => {}) }
    await media?.close()
  }
  /** Gives everything back. */
  async close() {
    await this.#leave()
    document.removeEventListener('visibilitychange', this.#seen)
    this.#renderer?.close()
    this.#renderer = null
    this.#become('empty')
  }
}
