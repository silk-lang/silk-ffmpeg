import { draw } from './render.js'

import { clipDuration as duration, sourceTime } from './timing.js'
const seconds = (value) => (Number.isFinite(value) ? Math.max(0, value) : 0)
const clamp = (value) => Math.min(1, Math.max(0, value))

// An incoming dissolve may use the part of the preceding clip that is not
// already dissolving in. This keeps every frame to at most two playing clips.
export function maxDissolve(clips, index) {
  const prev = clips[index - 1]
  if (!prev || !clips[index]) return 0
  return Math.max(0, Math.min(duration(prev) - seconds(prev.overlap), duration(clips[index])))
}

export function layoutVideo(clips) {
  let end = 0
  for (const [i, clip] of clips.entries()) {
    // Preserve the requested duration when a neighboring clip is trimmed.
    clip.overlap = Math.min(seconds(clip.dissolve), maxDissolve(clips, i))
    clip.at = end - clip.overlap
    end = clip.at + duration(clip)
  }
  return end
}

function layer(clip, playhead, weight) {
  const span = duration(clip)
  const elapsed = Math.min(span, Math.max(0, playhead - clip.at))
  const fadeIn = seconds(clip.videoIn)
  const fadeOut = seconds(clip.videoOut)
  const factor = span / Math.max(span, fadeIn + fadeOut)
  const alpha =
    weight *
    Math.min(1, fadeIn ? elapsed / (factor * fadeIn) : 1, fadeOut ? (span - elapsed) / (factor * fadeOut) : 1)
  return { clip, alpha, time: sourceTime(clip, clip.at + Math.min(elapsed, Math.max(0, span - 1e-6))) }
}

// Ordered by paint order. Keep the incoming layer even at zero opacity so
// preview and export start both video decoders on the same frame.
export function layersAt(clips, time) {
  if (!clips.length) return []
  let index = 0
  let high = clips.length
  while (index + 1 < high) {
    const mid = (index + high) >>> 1
    if (clips[mid].at <= time + 1e-9) index = mid
    else high = mid
  }
  const clip = clips[index]
  if (index && clip.overlap && time + 1e-9 < clip.at + clip.overlap) {
    const amount = clamp((time - clip.at) / clip.overlap)
    return [layer(clips[index - 1], time, 1 - amount), layer(clip, time, amount)]
  }
  return [layer(clip, time, 1)]
}

const scratch = new WeakMap()

// Each transformed clip has an opaque background, including letterboxing.
// Compositing that complete layer avoids applying opacity twice to the image.
export function composite(ctx, layers, getImage) {
  if (!layers.length) return false
  const images = layers.map(({ clip }) => getImage(clip))
  if (images.some((image) => !image)) return false
  const { width, height } = ctx.canvas
  const light = layers[0].alpha + (layers[1]?.alpha || 0)
  ctx.save()
  draw(ctx, images[0], layers[0].clip)
  if (layers[1]?.alpha) {
    let buffer = scratch.get(ctx)
    if (!buffer || buffer.canvas.width !== width || buffer.canvas.height !== height) {
      buffer = new OffscreenCanvas(width, height).getContext('2d', { alpha: false })
      scratch.set(ctx, buffer)
    }
    draw(buffer, images[1], layers[1].clip)
    ctx.globalAlpha = clamp(layers[1].alpha / light)
    ctx.drawImage(buffer.canvas, 0, 0)
  }
  if (light < 1) {
    ctx.globalAlpha = clamp(1 - light)
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, width, height)
  }
  ctx.restore()
  return true
}
