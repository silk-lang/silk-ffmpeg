import { createElement, Crop, X, RotateCcw, Scan } from 'lucide'
import { draw } from './render.js'

const clamp = (n, low, high) => Math.max(low, Math.min(high, Math.round(n)))
const rect = (x, y, width, height) => ({ x, y, width, height })
const mirror = (r, w) => rect(w - r.x - r.width, r.y, r.width, r.height)

// Keep numeric coordinates and drag handles in the same orientation as the
// preview. Only convert back to the unmodified video when applying the edit.
function turns(r, w, h, count) {
  for (let i = 0; i < count; i++) {
    r = rect(h - r.y - r.height, r.x, r.height, r.width)
    ;[w, h] = [h, w]
  }
  return r
}

function resize(r, edge, dx, dy, w, h, ratio) {
  const sx = edge.includes('e') ? 1 : edge.includes('w') ? -1 : 0
  const sy = edge.includes('s') ? 1 : edge.includes('n') ? -1 : 0
  // The opposite corner stays fixed. For a locked edge, the other axis
  // grows symmetrically about its midpoint, limited by the source frame.
  const ax = r.x + ((1 - sx) * r.width) / 2
  const ay = r.y + ((1 - sy) * r.height) / 2
  const maxW = sx ? (sx > 0 ? w - ax : ax) : 2 * Math.min(ax, w - ax)
  const maxH = sy ? (sy > 0 ? h - ay : ay) : 2 * Math.min(ay, h - ay)
  let width = r.width + dx * sx
  let height = r.height + dy * sy
  if (ratio) {
    if (!sx || (sy && Math.abs(dy * ratio) > Math.abs(dx))) width = height * ratio
    width = Math.min(width, maxH * ratio, maxW)
    height = width / ratio
  }
  width = clamp(width, 1, maxW)
  height = clamp(height, 1, maxH)
  return rect(
    clamp(ax - ((1 - sx) * width) / 2, 0, w - width),
    clamp(ay - ((1 - sy) * height) / 2, 0, h - height),
    width,
    height,
  )
}

const field = (id, label, max, min = 0, step = 1) =>
  `<label>${label}<input id="crop-${id}" type="number" min="${min}" max="${max}" step="${step}" required></label>`

// onApply receives {x,y,width,height} in integer source pixels or null for
// the full frame, plus a flag for resizing the project canvas. Neither
// the clip nor its previous crop is mutated by the dialog.
export function openCrop(clip, onApply) {
  const { video, width: sw, height: sh } = clip.asset
  const n = (((clip.rotate / 90) % 4) + 4) % 4
  const [w, h] = n % 2 ? [sh, sw] : [sw, sh]
  const full = rect(0, 0, w, h)
  const source = clip.crop ?? rect(0, 0, sw, sh)
  let draft = turns(clip.flip ? mirror(source, sw) : source, sw, sh, n)
  let ratio = null
  const dialog = document.createElement('dialog')
  dialog.id = 'crop-dialog'
  dialog.setAttribute('aria-labelledby', 'crop-title')
  dialog.innerHTML = `
    <form>
      <div class="crop-head">
        <h2 id="crop-title">Crop video</h2>
        <span>${w} × ${h} px</span>
        <button type="button" id="crop-close" aria-label="Close crop editor"></button>
      </div>
      <div class="crop-workspace">
        <div class="crop-stage">
          <div class="crop-source">
            <canvas aria-label="Full video frame"></canvas>
            <div class="crop-mask"></div>
            <div class="crop-box" tabindex="0" role="group" aria-label="Crop selection" aria-describedby="crop-help">
              ${['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((edge) => '<div data-edge="' + edge + '"></div>').join('')}
            </div>
          </div>
        </div>
        <div class="crop-panel">
          <label>Aspect ratio
            <select id="crop-aspect">
              <option value="free">Freeform</option>
              <option>16:9</option><option>9:16</option><option>1:1</option>
              <option>4:5</option><option>4:3</option><option value="custom">Custom</option>
            </select>
          </label>
          <div class="crop-pair" id="crop-custom" hidden>
            ${field('rx', 'Ratio width', 1e6, 0.001, 'any')}
            ${field('ry', 'Ratio height', 1e6, 0.001, 'any')}
          </div>
          <div class="crop-pair">
            ${field('width', 'Width (px)', w, 1)}
            ${field('height', 'Height (px)', h, 1)}
            ${field('x', 'X (px)', w - 1)}
            ${field('y', 'Y (px)', h - 1)}
          </div>
          <button type="button" id="crop-center">Center selection</button>
          <label class="crop-check"><input id="crop-fit" type="checkbox">Resize project canvas to crop</label>
        </div>
      </div>
      <p id="crop-help">Drag to draw a crop. Move it inside the frame or resize it with the handles.</p>
      <div class="crop-actions">
        <button type="button" id="crop-reset">Reset</button>
        <button type="button" id="crop-cancel">Cancel</button>
        <button type="submit" id="crop-apply" class="primary">Apply crop</button>
      </div>
    </form>`
  document.body.append(dialog)
  const get = (sel) => dialog.querySelector(sel)
  const fieldFor = (name) => get('#crop-' + name)
  const stage = get('.crop-stage'),
    frame = get('.crop-source'),
    box = get('.crop-box')
  const aspect = fieldFor('aspect'),
    rx = fieldFor('rx'),
    ry = fieldFor('ry')
  for (const [name, symbol] of [
    ['title', Crop],
    ['close', X],
    ['center', Scan],
    ['reset', RotateCcw],
  ]) {
    fieldFor(name).prepend(createElement(symbol))
  }

  const canvas = get('canvas')
  const size = Math.min(1, 1920 / Math.max(w, h))
  canvas.width = Math.max(1, Math.round(w * size))
  canvas.height = Math.max(1, Math.round(h * size))
  function paint() {
    if (video.readyState >= 2)
      draw(canvas.getContext('2d'), video, {
        ...clip,
        crop: null,
        scale: 100,
        x: 0,
        y: 0,
        fit: 'fit',
      })
  }
  video.addEventListener('loadeddata', paint)
  video.addEventListener('seeked', paint)
  const observer = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect
    const factor = Math.min((width - 32) / w, (height - 32) / h)
    frame.style.width = w * factor + 'px'
    frame.style.height = h * factor + 'px'
  })
  observer.observe(stage)

  function update(next, editing) {
    draft = next
    for (const key of Object.keys(draft)) {
      if (key !== editing) fieldFor(key).value = draft[key]
    }
    frame.style.setProperty('--cx', (100 * draft.x) / w + '%')
    frame.style.setProperty('--cy', (100 * draft.y) / h + '%')
    frame.style.setProperty('--cw', (100 * draft.width) / w + '%')
    frame.style.setProperty('--ch', (100 * draft.height) / h + '%')
    frame.classList.toggle('crop-full', draft.width === w && draft.height === h)
    box.setAttribute(
      'aria-label',
      `Crop ${draft.width} by ${draft.height} at ${draft.x}, ${draft.y}. Arrow keys move selection.`,
    )
  }
  function move(r, dx, dy) {
    update(rect(clamp(r.x + dx, 0, w - r.width), clamp(r.y + dy, 0, h - r.height), r.width, r.height))
  }
  function center(width, height) {
    update(rect(Math.round((w - width) / 2), Math.round((h - height) / 2), width, height))
  }
  function chooseRatio(keepSelection = false) {
    const custom = aspect.value === 'custom'
    fieldFor('custom').hidden = !custom
    rx.disabled = ry.disabled = !custom
    if (aspect.value === 'free') {
      ratio = null
      return
    }
    if (custom && (!rx.validity.valid || !ry.validity.valid)) return
    const [a, b] = custom ? [rx.valueAsNumber, ry.valueAsNumber] : aspect.value.split(':')
    ratio = a / b
    if (!keepSelection) center(clamp(h * ratio, 1, w), clamp(w / ratio, 1, h))
  }
  aspect.onchange = () => {
    rx.value = draft.width
    ry.value = draft.height
    // Custom locks the current crop until the user edits the ratio.
    chooseRatio(aspect.value === 'custom')
  }
  rx.oninput = ry.oninput = () => chooseRatio()
  for (const key of Object.keys(full)) {
    const input = fieldFor(key)
    function edit(typing) {
      if (!input.validity.valid) return
      const r = { ...draft, [key]: input.valueAsNumber }
      if (ratio && key === 'width') {
        r.width = clamp(r.width, 1, Math.min(w, Math.max(1, Math.round(h * ratio))))
        r.height = clamp(r.width / ratio, 1, h)
      }
      if (ratio && key === 'height') {
        r.height = clamp(r.height, 1, Math.min(h, Math.max(1, Math.round(w / ratio))))
        r.width = clamp(r.height * ratio, 1, w)
      }
      r.x = Math.min(w - r.width, r.x)
      r.y = Math.min(h - r.height, r.y)
      update(r, typing ? key : null)
    }
    input.oninput = () => edit(true)
    input.onchange = () => edit(false)
  }
  fieldFor('center').onclick = () => center(draft.width, draft.height)
  fieldFor('reset').onclick = () => {
    aspect.value = 'free'
    chooseRatio()
    update(full)
  }

  let drag
  frame.onpointerdown = (event) => {
    if (event.button !== 0 || drag) return
    event.preventDefault()
    box.focus({ preventScroll: true })
    const bounds = frame.getBoundingClientRect()
    const x = clamp(((event.clientX - bounds.left) * w) / bounds.width, 0, w - 1)
    const y = clamp(((event.clientY - bounds.top) * h) / bounds.height, 0, h - 1)
    const handle = event.target.dataset.edge
    const drawNew = !box.contains(event.target) || frame.classList.contains('crop-full') || event.shiftKey
    drag = {
      id: event.pointerId,
      x,
      y,
      r: draft,
      bounds,
      mode: handle || (drawNew ? 'new' : 'move'),
      left: event.clientX,
      top: event.clientY,
    }
    frame.setPointerCapture(event.pointerId)
  }
  frame.onpointermove = (event) => {
    if (!drag || drag.id !== event.pointerId) return
    const { r, x, y, bounds, left, top, mode } = drag
    const dx = ((event.clientX - left) * w) / bounds.width
    const dy = ((event.clientY - top) * h) / bounds.height
    if (mode === 'move') move(r, dx, dy)
    else if (mode === 'new') {
      if (Math.hypot(event.clientX - left, event.clientY - top) < 3) return
      update(
        resize(rect(x, y, 0, 0), (dy < 0 && y ? 'n' : 's') + (dx < 0 && x ? 'w' : 'e'), dx, dy, w, h, ratio),
      )
    } else update(resize(r, mode, dx, dy, w, h, ratio))
  }
  frame.onpointercancel = () => {
    if (drag) update(drag.r)
  }
  frame.onlostpointercapture = () => {
    drag = null
  }
  box.onkeydown = (e) => {
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (!direction) return
    e.preventDefault()
    const by = e.shiftKey ? 10 : 1
    move(draft, direction[0] * by, direction[1] * by)
  }
  dialog.onkeydown = (e) => e.stopPropagation()
  fieldFor('close').onclick = fieldFor('cancel').onclick = () => dialog.close()
  dialog.onclose = () => {
    observer.disconnect()
    video.removeEventListener('loadeddata', paint)
    video.removeEventListener('seeked', paint)
    dialog.remove()
  }
  get('form').onsubmit = (e) => {
    e.preventDefault()
    let result = turns(draft, w, h, (4 - n) % 4)
    if (clip.flip) result = mirror(result, sw)
    const crop = result.width === sw && result.height === sh ? null : result
    dialog.close()
    onApply(crop, fieldFor('fit').checked)
  }
  chooseRatio()
  update(draft)
  dialog.showModal()
  paint()
}
