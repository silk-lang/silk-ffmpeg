// Media and undo history live only in this tab. Object URLs belong to the
// source file, so splitting and duplicating a scene never copy media data.
export const context = new AudioContext({ sampleRate: 48000 })
export const master = context.createGain()
master.connect(context.destination)
const once = (element, event) =>
  new Promise((resolve, reject) => {
    const clean = () => {
      element.removeEventListener(event, done)
      element.removeEventListener('error', fail)
    }
    const done = () => {
      clean()
      resolve()
    }
    const fail = () => {
      clean()
      reject(Error('Unsupported media. Try another file.'))
    }
    element.addEventListener(event, done)
    element.addEventListener('error', fail)
  })

export function waveform(buffer) {
  if (!buffer) return null
  const data = buffer.getChannelData(0)
  const peaks = new Float32Array(1800)
  const stride = Math.max(1, Math.floor(data.length / 4000000))
  for (let i = 0; i < data.length; i += stride) {
    const bin = Math.floor((i / data.length) * peaks.length)
    peaks[bin] = Math.max(peaks[bin], Math.abs(data[i]))
  }
  const peak = Math.max(0.001, ...peaks)
  return peaks.map((v) => v / peak)
}

export async function readFile(file, audio) {
  const asset = { file, name: file.name, thumbs: [] }
  if (!audio) {
    const v = document.createElement('video')
    v.playsInline = true
    v.muted = true
    v.preload = 'auto'
    v.src = URL.createObjectURL(file)
    try {
      await once(v, 'loadeddata')
      if (!v.videoWidth || !Number.isFinite(v.duration)) throw Error('Choose a playable video.')
      asset.video = v
      asset.duration = v.duration
      asset.width = v.videoWidth
      asset.height = v.videoHeight
      asset.thumbs.push(thumb(v))
    } catch (e) {
      URL.revokeObjectURL(v.src)
      throw e
    }
  }
  try {
    asset.buffer = await context.decodeAudioData(await file.arrayBuffer())
    asset.peaks = waveform(asset.buffer)
    if (audio) asset.duration = asset.buffer.duration
  } catch {
    if (audio) throw Error('Cannot read audio from ' + file.name)
    if (asset.video.webkitAudioDecodedByteCount > 0 || asset.video.mozHasAudio) asset.unreadable = true
  }
  return asset
}

function thumb(v) {
  const canvas = document.createElement('canvas')
  canvas.width = 160
  canvas.height = 90
  const scale = Math.max(160 / v.videoWidth, 90 / v.videoHeight)
  const w = v.videoWidth * scale,
    h = v.videoHeight * scale
  canvas.getContext('2d').drawImage(v, (160 - w) / 2, (90 - h) / 2, w, h)
  return canvas.toDataURL('image/jpeg', 0.8)
}

export async function filmstrip(asset) {
  const v = document.createElement('video')
  v.muted = true
  v.playsInline = true
  v.src = asset.video.src
  const thumbs = [asset.thumbs[0]]
  try {
    await once(v, 'loadeddata')
    const count = Math.min(24, Math.ceil(asset.duration * 1.5))
    for (let i = 1; i < count; i++) {
      v.currentTime = (i * asset.duration) / count
      await once(v, 'seeked')
      thumbs.push(thumb(v))
    }
    asset.thumbs = thumbs
  } finally {
    v.removeAttribute('src')
    v.load()
  }
}

// The same graph feeds speakers for playback and the offline mix for export.
export function schedule(ctx, destination, clips, position, origin) {
  const sources = []
  for (const clip of clips) {
    if (!clip.asset.buffer || clip.muted || !clip.volume) continue
    const { start, end, at, pan, volume } = clip
    const from = Math.max(0, position - at)
    const duration = end - start
    if (from >= duration || start + from >= clip.asset.buffer.duration) continue
    const source = ctx.createBufferSource()
    source.buffer = clip.asset.buffer
    const gain = ctx.createGain(),
      stereo = ctx.createStereoPanner()
    stereo.pan.value = pan / 100
    const t = origin + Math.max(0, at - position)
    const fadeIn = Math.min(clip.fadeIn, duration / 2),
      fadeOut = Math.min(clip.fadeOut, duration / 2)
    const level = volume / 100
    gain.gain.setValueAtTime(
      level * Math.min(1, fadeIn ? from / fadeIn : 1, fadeOut ? (duration - from) / fadeOut : 1),
      t,
    )
    if (fadeIn > from) gain.gain.linearRampToValueAtTime(level, t + fadeIn - from)
    if (fadeOut) {
      if (from < duration - fadeOut) gain.gain.setValueAtTime(level, t + duration - fadeOut - from)
      gain.gain.linearRampToValueAtTime(0, t + duration - from)
    }
    source.connect(gain).connect(stereo).connect(destination)
    source.start(t, start + from, duration - from)
    sources.push(source)
  }
  return sources
}

export async function mix(clips, duration) {
  const ctx = new OfflineAudioContext(2, Math.ceil(48000 * duration), 48000)
  schedule(ctx, ctx.destination, clips, 0, 0)
  return ctx.startRendering()
}
