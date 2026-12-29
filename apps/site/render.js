// Preview, frame grabs and export use the same crop in output coordinates.
export function draw(ctx, image, clip) {
  const { width: w, height: h } = ctx.canvas
  const iw = image.videoWidth || image.width,
    ih = image.videoHeight || image.height
  const [rw, rh] = clip.rotate % 180 ? [ih, iw] : [iw, ih]
  const scale = ((clip.fit === 'fill' ? Math.max : Math.min)(w / rw, h / rh) * clip.scale) / 100
  const overflowX = Math.max(0, rw * scale - w),
    overflowY = Math.max(0, rh * scale - h)
  ctx.fillStyle = '#101016'
  ctx.fillRect(0, 0, w, h)
  ctx.save()
  ctx.translate(w / 2 - (clip.x * overflowX) / 2, h / 2 - (clip.y * overflowY) / 2)
  ctx.rotate((clip.rotate * Math.PI) / 180)
  ctx.scale(clip.flip ? -scale : scale, scale)
  ctx.drawImage(image, -iw / 2, -ih / 2, iw, ih)
  ctx.restore()
  return [overflowX, overflowY]
}
