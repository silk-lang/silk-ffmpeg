import { clipDuration } from './timing.js'

// Preserve pitch only on audible, retimed clips. Process the trimmed source
// in a worker, then reuse its PCM for preview, the soundtrack and export.
const cache = new WeakMap()
async function adjust(context, clip, signal) {
  const { asset, speed, start, end } = clip
  const key = [start, end, speed].join('/')
  const entries = cache.get(asset) || new Map()
  if (entries.has(key)) return entries.get(key)
  const source = asset.buffer
  const from = Math.round(start * source.sampleRate)
  const to = Math.round(end * source.sampleRate)
  if (from >= source.length) return null
  const samples = [0, Math.min(1, source.numberOfChannels - 1)].map((i) =>
    source.getChannelData(i).slice(from, to),
  )
  const worker = new Worker('/process.js', { type: 'module' })
  let cancel
  try {
    const bytes = await new Promise((resolve, reject) => {
      cancel = () => reject(signal.reason)
      signal.addEventListener('abort', cancel, { once: true })
      worker.onerror = () => reject(Error('Cannot load the audio processor.'))
      worker.onmessage = ({ data }) => (data.error ? reject(Error(data.error)) : resolve(data.wav))
      worker.postMessage(
        { tempo: speed, samples },
        samples.map((s) => s.buffer),
      )
    })
    const buffer = await context.decodeAudioData(bytes)
    signal.throwIfAborted()
    if (entries.size >= 2) entries.delete(entries.keys().next().value)
    entries.set(key, buffer)
    cache.set(asset, entries)
    return buffer
  } finally {
    signal.removeEventListener('abort', cancel)
    worker.terminate()
  }
}

export async function prepareSound(context, clips, signal, offset = 0) {
  const result = []
  for (const c of clips) {
    signal.throwIfAborted()
    if (c.muted || !c.volume || !c.asset.buffer || c.at + clipDuration(c) <= offset) continue
    if (c.speed === 1 || !c.keepPitch) result.push(c)
    else {
      const buffer = await adjust(context, c, signal)
      if (buffer) result.push({ ...c, asset: { buffer }, speed: 1, start: 0, end: clipDuration(c) })
    }
  }
  return result
}
