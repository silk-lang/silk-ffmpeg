// A crop is a rectangle in original source pixels, before mirror and rotation.
// Preview, snapshots and export all use the same aspect-preserving transform.
export function draw(ctx, image, clip) {
  const { width: w, height: h } = ctx.canvas
  const { x, y, width, height } = clip.crop ?? {
    x: 0,
    y: 0,
    width: image.videoWidth || image.width,
    height: image.videoHeight || image.height,
  }
  const [rw, rh] = clip.rotate % 180 ? [height, width] : [width, height]
  const fit = clip.fit === 'fill' ? Math.max : Math.min
  const scale = fit(w / rw, h / rh) * (clip.scale / 100)
  ctx.save()
  ctx.fillStyle = '#101016'
  ctx.fillRect(0, 0, w, h)
  ctx.translate(w * (0.5 + clip.x / 100), h * (0.5 + clip.y / 100))
  ctx.rotate((clip.rotate * Math.PI) / 180)
  ctx.scale(clip.flip ? -scale : scale, scale)
  ctx.drawImage(image, x, y, width, height, -width / 2, -height / 2, width, height)
  ctx.restore()
}
