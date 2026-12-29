import { draw } from './render.js'
import { context, master, readFile, filmstrip, schedule, mix, waveform } from './media.js'
import {
  createElement,
  ShieldCheck,
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
  Terminal,
  Copy,
  CopyPlus,
  Check,
  CodeXml,
  Moon,
  Sun,
  Crop,
  Scissors,
  AudioLines,
  RotateCw,
  VolumeX,
  Camera,
  Play,
  Pause,
  Volume2,
  Maximize,
  RotateCcw,
  Download,
  X,
  Video,
  Undo2,
  Redo2,
  Trash2,
  FilePlus2,
  Plus,
  Minus,
  Repeat2,
  SkipBack,
  SkipForward,
  Mic,
  Square,
  FlipHorizontal2,
  Music2,
  Image,
  Film,
  GripVertical,
  MonitorUp,
} from 'lucide'
const Github = [
  [
    'path',
    {
      fill: 'currentColor',
      stroke: 'none',
      d: 'M12 0C5.37 0 0 5.37 0 12c0 5.3 3.44 9.8 8.21 11.39.6.11.82-.26.82-.58v-2.23c-3.34.73-4.04-1.41-4.04-1.41-.55-1.38-1.34-1.75-1.34-1.75-1.09-.74.08-.73.08-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.83 2.81 1.3 3.5.99.11-.78.42-1.31.76-1.61-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.12-.3-.54-1.52.12-3.18 0 0 1.01-.32 3.3 1.23a11.48 11.48 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.66.24 2.88.12 3.18a4.66 4.66 0 0 1 1.24 3.22c0 4.61-2.81 5.62-5.49 5.92.43.38.81 1.11.81 2.24v3.27c0 .32.22.69.83.58A12 12 0 0 0 24 12C24 5.37 18.63 0 12 0Z',
    },
  ],
]
const icons = {
  Github,
  ShieldCheck,
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
  Terminal,
  Copy,
  CopyPlus,
  Check,
  CodeXml,
  Moon,
  Sun,
  Crop,
  Scissors,
  AudioLines,
  RotateCw,
  VolumeX,
  Camera,
  Play,
  Pause,
  Volume2,
  Maximize,
  RotateCcw,
  Download,
  X,
  Video,
  Undo2,
  Redo2,
  Trash2,
  FilePlus2,
  Plus,
  Minus,
  Repeat2,
  SkipBack,
  SkipForward,
  Mic,
  Square,
  FlipHorizontal2,
  Music2,
  Image,
  Film,
  GripVertical,
  MonitorUp,
}
const $ = (sel) => document.querySelector(sel)
const all = (sel) => [...document.querySelectorAll(sel)]
function drawIcons() {
  for (const el of all('i[data-icon]')) {
    if (el.firstChild?.dataset.symbol === el.dataset.icon) continue
    const svg = createElement(icons[el.dataset.icon])
    svg.dataset.symbol = el.dataset.icon
    svg.setAttribute('stroke-width', '1.9')
    el.replaceChildren(svg)
  }
}
const icon = (name) => '<i data-icon="' + name + '" aria-hidden="true"></i>'
function control(selector, label, symbol) {
  const el = $(selector)
  el.title = label
  el.setAttribute('aria-label', label)
  el.innerHTML = icon(symbol)
  drawIcons()
}

const theme = document.documentElement.classList
function setTheme(dark) {
  theme.toggle('dark', dark)
  control('#theme', dark ? 'Use light theme' : 'Use dark theme', dark ? 'Sun' : 'Moon')
}
setTheme(localStorage.getItem('theme') === 'dark')
$('#theme').onclick = () => {
  setTheme(!theme.contains('dark'))
  localStorage.setItem('theme', theme.contains('dark') ? 'dark' : 'light')
}
for (const [trigger, code] of [
  ['.install', '.install code'],
  ['#copy-code', 'pre code'],
]) {
  $(trigger).onclick = async () => {
    try {
      await navigator.clipboard.writeText($(code).textContent)
      const el = $(trigger).lastElementChild
      el.setAttribute('data-icon', 'Check')
      drawIcons()
      setTimeout(() => {
        $(trigger).lastElementChild.setAttribute('data-icon', 'Copy')
        drawIcons()
      }, 1600)
    } catch {
      const range = document.createRange()
      range.selectNodeContents($(code))
      getSelection().removeAllRanges()
      getSelection().addRange(range)
    }
  }
}

const canvas = $('#preview'),
  ctx = canvas.getContext('2d'),
  options = $('#options')
const picker = $('#picker'),
  modal = $('#modal'),
  tracks = $('.tracks'),
  lanes = $('.lanes')
const clamp = (v, min, max) => Math.max(min, Math.min(max, v))
const stamp = (t) =>
  String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(Math.floor(t % 60)).padStart(2, '0')
const round = (n) => Math.round(n * 1000) / 1000
const length = (c) => c.end - c.start
const presetRatios = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '4:5': 4 / 5, '4:3': 4 / 3, '21:9': 21 / 9 }
const fresh = () => ({
  assets: [],
  clips: [],
  selected: 0,
  time: 0,
  ratio: '16:9',
  history: [],
  future: [],
  bed: null,
  zoom: 1,
  demo: true,
  loop: false,
})
const projects = { video: fresh(), audio: fresh() }
let p = projects.video,
  playing = false,
  clock,
  sounding = [],
  overflow = [0, 0],
  busy = false,
  recorder
const isAudio = () => p === projects.audio
const chosen = () => p.clips[p.selected]
const duration = () => p.clips.reduce((end, c) => Math.max(end, c.at + length(c)), 0)
const findAt = (time) => p.clips.find((c) => c.at <= time && c.at + length(c) > time) || p.clips.at(-1)
const active = () => (isAudio() ? chosen() : findAt(p.time))
const makeClip = (asset, at = 0) => ({
  asset,
  at,
  start: 0,
  end: asset.duration,
  volume: 100,
  pan: 0,
  fadeIn: 0,
  fadeOut: 0,
  muted: false,
  fit: 'fill',
  scale: 100,
  x: 0,
  y: 0,
  rotate: 0,
  flip: false,
})
let noticeTimer
function notice(text) {
  $('.notice').textContent = text
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => ($('.notice').textContent = ''), 4200)
}
function snapshot() {
  return {
    clips: p.clips.map((c) => ({ ...c })),
    time: p.time,
    selected: p.selected,
    ratio: p.ratio,
    bed: p.bed,
  }
}
function remember() {
  pause()
  p.history.push(snapshot())
  if (p.history.length > 50) p.history.shift()
  p.future = []
  buttons()
}
function restore(from, to) {
  if (!from.length) return
  pause()
  to.push(snapshot())
  Object.assign(p, from.pop())
  render()
}
function layout() {
  let t = 0
  if (!isAudio())
    for (const c of p.clips) {
      c.at = t
      t += length(c)
    }
  p.time = clamp(p.time, 0, duration())
}
function focus(index, offset = 0) {
  pause()
  p.selected = clamp(index, 0, Math.max(0, p.clips.length - 1))
  layout()
  p.time = chosen() ? chosen().at + clamp(offset, 0, Math.max(0, length(chosen()) - 0.001)) : 0
  render()
}
function buttons() {
  const c = chosen()
  $('#mix').disabled = !c
  $('#undo').disabled = !p.history.length
  $('#redo').disabled = !p.future.length
  for (const id of ['play', 'prev', 'next', 'reset', 'export', 'duplicate', 'delete', 'snapshot'])
    $('#' + id).disabled = !c
  $('#left').disabled = !c || (isAudio() ? c.at === 0 : p.selected === 0)
  $('#right').disabled = !c || (!isAudio() && p.selected === p.clips.length - 1)
  $('#loop').setAttribute('aria-pressed', p.loop)
}
function audioClips() {
  return p.bed ? [...p.clips, p.bed] : p.clips
}
$('#remove-bed').onclick = () => {
  remember()
  p.bed = null
  render()
}
$('#mix').onclick = async () => {
  if (busy || recorder || !duration()) return
  if (!projects.video.clips.length) return notice('Import video before adding a soundtrack.')
  if (!p.clips.some((c) => !c.muted && c.volume)) return notice('Unmute a track to create a mix.')
  pause()
  busy = true
  $('#mix').disabled = true
  try {
    const buffer = await mix(p.clips, duration())
    const asset = { buffer, peaks: waveform(buffer), duration: buffer.duration }
    p = projects.video
    remember()
    p.bed = makeClip(asset)
    p.time = 0
    focus(0)
    notice('Mix added from the start of the video.')
  } catch {
    notice('Could not render the soundtrack. Try a shorter mix.')
  } finally {
    busy = false
    $('#mix').disabled = false
  }
}
function change(mode) {
  if (busy || recorder) return notice('Finish the current import or recording first.')
  pause()
  p = projects[mode]
  render()
  if (!p.loaded) loadDemo()
}
$('#audio').onclick = () => change('audio')
$('#video').onclick = () => change('video')
$('#undo').onclick = () => restore(p.history, p.future)
$('#redo').onclick = () => restore(p.future, p.history)
$('#loop').onclick = () => {
  p.loop = !p.loop
  buttons()
}
$('#duplicate').onclick = () => {
  remember()
  const c = chosen()
  p.clips.splice(p.selected + 1, 0, { ...c, at: c.at + length(c) })
  focus(p.selected + 1)
}
$('#delete').onclick = () => {
  remember()
  p.clips.splice(p.selected, 1)
  focus(p.selected)
}
$('#split').onclick = () => {
  const c = chosen(),
    cut = c.start + p.time - c.at
  if (cut <= c.start + 0.04 || cut >= c.end - 0.04)
    return notice('Move the playhead inside the selected clip first.')
  remember()
  p.clips.splice(p.selected + 1, 0, { ...c, start: cut, at: p.time, fadeIn: 0 })
  c.end = cut
  c.fadeOut = 0
  focus(p.selected + 1)
}
function reorder(from, to) {
  const [c] = p.clips.splice(from, 1)
  p.clips.splice(to, 0, c)
  focus(to)
}
function move(delta) {
  remember()
  if (isAudio()) {
    chosen().at = Math.max(0, chosen().at + delta * 0.25)
    focus(p.selected)
  } else reorder(p.selected, p.selected + delta)
}
$('#left').onclick = () => move(-1)
$('#right').onclick = () => move(1)
$('#reset').onclick = () => {
  remember()
  p.clips[p.selected] = makeClip(chosen().asset, chosen().at)
  focus(p.selected)
}
function append(asset) {
  remember()
  p.clips.push(makeClip(asset, isAudio() ? p.time : duration()))
  focus(p.clips.length - 1)
}

function showAssets() {
  const scroller = $('.assets')
  const scrollTop = scroller.scrollTop,
    scrollLeft = scroller.scrollLeft
  scroller.replaceChildren()
  for (const asset of p.assets) {
    const b = document.createElement('button')
    b.className = 'asset'
    b.title = 'Add ' + asset.name + ' to timeline'
    b.innerHTML = '<div class="thumb"></div><span><b></b><small></small></span>' + icon('Plus')
    b.querySelector('b').textContent = asset.name
    b.querySelector('small').textContent = stamp(Math.round(asset.duration))
    if (asset.thumbs.length) b.firstChild.style.backgroundImage = 'url(' + asset.thumbs[0] + ')'
    else b.firstChild.innerHTML = icon('AudioLines')
    b.onclick = () => append(asset)
    scroller.append(b)
  }
  scroller.scrollTop = scrollTop
  scroller.scrollLeft = scrollLeft
}
function clearProject() {
  pause()
  for (const a of p.assets) if (a.video) URL.revokeObjectURL(a.video.src)
  Object.assign(p, fresh(), { loaded: true, demo: false })
  render()
}
$('#clear').onclick = () => {
  if (busy || recorder) return
  if (
    !p.assets.length ||
    (p.demo && !p.bed) ||
    confirm('Clear this project and all its edits? Your original files are safe.')
  )
    clearProject()
}
$('#import').onclick = $('#empty').onclick = () => picker.click()
picker.onchange = () => {
  importFiles([...picker.files])
  picker.value = ''
}
for (const event of ['dragover', 'dragleave', 'drop'])
  window.addEventListener(event, (e) => {
    e.preventDefault()
    if (event === 'dragleave' && e.relatedTarget) return
    document.body.classList.toggle('dragging', event === 'dragover' && e.dataTransfer.types.includes('Files'))
    if (event === 'drop' && e.dataTransfer.files.length) importFiles([...e.dataTransfer.files])
  })
async function loadDemo() {
  const project = p
  project.loaded = true
  const files = isAudio() ? ['alpine.mp3', 'dolomites.mp4'] : ['dolomites.mp4', 'lake.mp4', 'sunset.mp4']
  try {
    const assets = await Promise.all(
      files.map(async (name) => {
        const r = await fetch('/' + name)
        if (!r.ok) throw Error('Demo unavailable')
        return readFile(
          new File([await r.blob()], name, { type: r.headers.get('Content-Type') }),
          project === projects.audio,
        )
      }),
    )
    if (!project.demo) {
      for (const a of assets) if (a.video) URL.revokeObjectURL(a.video.src)
      return
    }
    project.assets = assets
    project.clips = assets.map((a) => makeClip(a))
    if (project === projects.audio) {
      assets[1].name = 'Mountain wind'
      Object.assign(project.clips[1], { at: 2, volume: 60, fadeIn: 1, fadeOut: 1 })
    } else for (const c of project.clips) c.end = Math.min(c.end, 6)
    project.time = 2.4
    project.clips.forEach((c) => prepare(c.asset))
    if (project === p) render()
  } catch {
    if (project.demo && p === project) {
      project.demo = false
      render()
      notice('Import a file to start editing.')
    }
  }
}
function prepare(asset) {
  if (!asset.video) return
  asset.video.onseeked = () => {
    if (active()?.asset === asset) paint()
  }
  if (!p.demo)
    filmstrip(asset)
      .then(() => {
        if (p.assets.includes(asset) && !drag) timeline()
      })
      .catch(() => {})
}
async function importFiles(files) {
  if (busy || recorder || !files.length || modal.open) return
  busy = true
  pause()
  $('#import span').textContent = 'Reading…'
  const assets = []
  const errors = []
  for (const file of files) {
    try {
      assets.push(await readFile(file, isAudio()))
    } catch (e) {
      errors.push(e.message)
    }
  }
  if (assets.length) {
    if (p.demo) {
      const bed = p.bed
      clearProject()
      p.bed = bed
    }
    remember()
    const index = p.clips.length
    p.assets.push(...assets)
    for (const a of assets) {
      prepare(a)
      p.clips.push(makeClip(a, isAudio() ? p.time : 0))
    }
    if (index === 0 && !isAudio()) {
      const a = assets[0],
        ratio = a.width / a.height
      p.ratio = Object.keys(presetRatios).find((k) => Math.abs(presetRatios[k] - ratio) < 0.01) || 'Original'
    }
    focus(index)
  }
  if (errors.length) notice(errors[0])
  else if (assets.some((a) => a.unreadable))
    notice('This browser cannot read the audio track. Only video was imported.')
  busy = false
  $('#import span').textContent = 'Import media'
}
$('#record').onclick = async () => {
  if (recorder) {
    if (recorder.state === 'recording') recorder.stop()
    return
  }
  if (busy) return
  let stream
  pause()
  busy = true
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    recorder = new MediaRecorder(stream)
    const chunks = []
    recorder.ondataavailable = (e) => chunks.push(e.data)
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop())
      const type = recorder.mimeType
      recorder = null
      buttons()
      $('#record').innerHTML = icon('Mic') + '<span>Record</span>'
      $('#record').classList.remove('recording')
      drawIcons()
      importFiles([new File(chunks, 'Recording.' + (type.includes('mp4') ? 'm4a' : 'webm'), { type })])
    }
    recorder.start()
    $('#export').disabled = true
    $('#record').classList.add('recording')
    $('#record').innerHTML = icon('Square') + '<span>Stop recording</span>'
    drawIcons()
  } catch {
    stream?.getTracks().forEach((t) => t.stop())
    recorder = null
    notice('Allow microphone access to record in this browser.')
  } finally {
    busy = false
  }
}

function ratio() {
  const a = p.assets[0]
  return presetRatios[p.ratio] || (a ? a.width / a.height : 16 / 9)
}
function dimensions(longest) {
  const r = ratio()
  return r >= 1 ? [longest, 2 * Math.round(longest / r / 2)] : [2 * Math.round((longest * r) / 2), longest]
}
function wave(g, c, w, h, color) {
  const peaks = c.asset.peaks
  if (!peaks) return
  g.fillStyle = color
  for (let i = 0; i < w; i += 3) {
    const fraction = (c.start + (length(c) * i) / w) / c.asset.duration
    const level = peaks[Math.min(peaks.length - 1, Math.floor(peaks.length * fraction))]
    const bar = Math.max(1, level * h * 0.97)
    g.fillRect(i, (h - bar) / 2, 2, bar)
  }
}
function paint() {
  const c = active()
  if (!c) return
  if (isAudio()) {
    const w = canvas.width,
      h = canvas.height
    ctx.fillStyle = '#161429'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#ffffff12'
    for (let x = 0; x < w; x += 80) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, h)
      ctx.stroke()
    }
    ctx.fillStyle = '#fff'
    ctx.font = '500 30px Inter'
    ctx.fillText(c.asset.name, 38, 64, w - 88)
    ctx.save()
    ctx.translate(0, h * 0.18)
    wave(ctx, c, w, h * 0.64, '#a88bff')
    const x = clamp((p.time - c.at) / length(c), 0, 1) * w
    ctx.fillStyle = '#7654f84a'
    ctx.fillRect(0, 0, x, h * 0.64)
    ctx.fillStyle = 'white'
    ctx.fillRect(x, 0, 3, h * 0.64)
    ctx.restore()
    ctx.font = '24px Plex'
    ctx.fillText('TRACK ' + (p.selected + 1) + '   /   ' + stamp(length(c)), 38, h - 42)
  } else if (c.asset.video.readyState >= 2) overflow = draw(ctx, c.asset.video, c)
}
function sync() {
  const c = active()
  if (!c) return
  if (!isAudio()) {
    const v = c.asset.video
    for (const a of p.assets) if (a.video !== v && !a.video.paused) a.video.pause()
    const pos = clamp(c.start + p.time - c.at, c.start, Math.max(c.start, c.end - 0.001))
    if (!playing && v.readyState >= 2 && Math.abs(v.currentTime - pos) > 0.001) paint()
    if (Math.abs(v.currentTime - pos) > (playing ? 0.12 : 0.001)) v.currentTime = pos
    if (playing && v.paused) v.play().catch(() => {})
  }
  paint()
}
function pointer() {
  $('time b').textContent = stamp(p.time) + '.' + String(Math.floor(p.time * 100) % 100).padStart(2, '0')
  $('time span').textContent = ' / ' + stamp(Math.round(duration()))
  const x = p.time / Math.max(0.001, duration())
  $('.needle').style.left = x * 100 + '%'
  $('.needle').setAttribute('aria-valuenow', round(p.time))
  const c = chosen()
  $('#split').disabled = !c || p.time < c.at + 0.041 || p.time > c.at + length(c) - 0.041
  if (playing) {
    const scroll = $('.scroll')
    const px = tracks.clientWidth * x
    if (px < scroll.scrollLeft || px > scroll.scrollLeft + scroll.clientWidth)
      scroll.scrollLeft = Math.max(0, px - 45)
  }
}
function seek(t, select = true) {
  p.time = clamp(t, 0, duration())
  if (!isAudio() && select && chosen() !== active()) {
    p.selected = p.clips.indexOf(active())
    inspector()
    highlight()
    buttons()
  }
  pointer()
  sync()
}
function pause() {
  if (!playing) return
  playing = false
  cancelAnimationFrame(clock)
  for (const s of sounding) s.stop()
  for (const a of p.assets) a.video?.pause()
  control('#play', 'Play', 'Play')
}
async function toggle() {
  if (playing) return pause()
  if (!duration() || modal.open) return
  await context.resume()
  if (p.time >= duration() - 0.001) p.time = 0
  const start = context.currentTime,
    offset = p.time
  sounding = schedule(context, master, audioClips(), offset, start)
  playing = true
  control('#play', 'Pause', 'Pause')
  function tick() {
    const t = context.currentTime - start + offset
    if (t >= duration()) {
      pause()
      seek(duration())
      if (p.loop) toggle()
      return
    }
    seek(t)
    clock = requestAnimationFrame(tick)
  }
  tick()
}
$('#play').onclick = toggle
$('#prev').onclick = () => {
  pause()
  seek(Math.max(0, ...p.clips.map((c) => c.at).filter((t) => t < p.time - 0.05)))
}
$('#next').onclick = () => {
  pause()
  seek(Math.min(duration(), ...p.clips.map((c) => c.at).filter((t) => t > p.time + 0.05)))
}
$('#sound').onclick = () => {
  master.gain.value = +!master.gain.value
  control(
    '#sound',
    master.gain.value ? 'Mute playback' : 'Unmute playback',
    master.gain.value ? 'Volume2' : 'VolumeX',
  )
}
$('#full').onclick = () =>
  document.fullscreenElement ? document.exitFullscreen() : $('.monitor').requestFullscreen()
$('#snapshot').onclick = () => {
  pause()
  openModal(
    'Save frame',
    select('Image format', 'image', { png: 'PNG', jpeg: 'JPEG', webp: 'WebP' }),
    'Save frame',
    async (id, fail) => {
      const c = active(),
        out = document.createElement('canvas')
      ;[out.width, out.height] = dimensions(Math.max(c.asset.width, c.asset.height))
      if (c.asset.video.seeking)
        await new Promise((done) => c.asset.video.addEventListener('seeked', done, { once: true }))
      if (generation !== id) return
      draw(out.getContext('2d'), c.asset.video, c)
      const ext = $('#image').value
      out.toBlob(
        (blob) => {
          if (generation !== id) return
          if (blob?.type !== 'image/' + ext) return fail('Image format unavailable. Try PNG.')
          complete(blob, ext)
        },
        'image/' + ext,
        0.95,
      )
    },
  )
}

function select(label, id, values, initial) {
  return (
    '<label>' +
    label +
    '<select id="' +
    id +
    '">' +
    Object.entries(values)
      .map(
        ([k, v]) => '<option value="' + k + '" ' + (k === initial ? 'selected' : '') + '>' + v + '</option>',
      )
      .join('') +
    '</select></label>'
  )
}
function number(label, id, value, max) {
  return (
    '<label>' +
    label +
    '<input id="' +
    id +
    '" type="number" value="' +
    round(value) +
    '" min="0" max="' +
    max +
    '" step="any"></label>'
  )
}
function slider(label, key, min, max, unit = '') {
  const value = chosen()[key]
  return (
    '<label class="slider">' +
    label +
    '<output>' +
    value +
    unit +
    '</output><input type="range" id="' +
    key +
    '" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    (unit === 's' ? 0.01 : 1) +
    '" value="' +
    value +
    '" data-unit="' +
    unit +
    '"></label>'
  )
}
function rangeFill(input) {
  input.style.setProperty('--fill', (100 * (input.value - input.min)) / (input.max - input.min) + '%')
}
function inspector() {
  const c = chosen()
  if (!c) {
    options.innerHTML = '<p>Select a clip in the timeline to edit it.</p>'
    return
  }
  let html = ''
  if (!isAudio()) {
    html += select(
      'Canvas ratio',
      'ratio',
      {
        '16:9': '16:9   ·   Landscape',
        '9:16': '9:16   ·   Portrait',
        '1:1': '1:1   ·   Square',
        '4:5': '4:5   ·   Social',
        '4:3': '4:3   ·   Classic',
        '21:9': '21:9   ·   Cinema',
        Original: 'Original',
      },
      p.ratio,
    )
    html +=
      '<div class="transform"><button id="fit" aria-pressed="' +
      (c.fit === 'fit') +
      '">Fit</button><button id="fill" aria-pressed="' +
      (c.fit === 'fill') +
      '">' +
      icon('Crop') +
      'Crop</button><button id="rotate" title="Rotate 90°" aria-label="Rotate 90°">' +
      icon('RotateCw') +
      '</button><button id="flip" title="Mirror" aria-label="Mirror" aria-pressed="' +
      c.flip +
      '">' +
      icon('FlipHorizontal2') +
      '</button></div>'
    html += slider('Zoom', 'scale', 100, 300, '%')
  } else {
    html += number('Position (s)', 'at', c.at, 36000)
    html += slider('Pan', 'pan', -100, 100)
  }
  html +=
    '<div class="pair">' +
    number('Trim in (s)', 'start', c.start, c.asset.duration) +
    number('Trim out (s)', 'end', c.end, c.asset.duration) +
    '</div>'
  html +=
    '<div class="volume"><button id="mute" aria-label="Mute clip" aria-pressed="' +
    c.muted +
    '">' +
    icon(c.muted ? 'VolumeX' : 'Volume2') +
    '</button>' +
    slider('Volume', 'volume', 0, 150, '%') +
    '</div>'
  if (isAudio()) {
    html +=
      slider('Fade in', 'fadeIn', 0, length(c) / 2, 's') +
      slider('Fade out', 'fadeOut', 0, length(c) / 2, 's')
    html +=
      '<button id="solo" aria-pressed="' +
      (p.clips.length > 1 && !c.muted && p.clips.every((a) => a === c || a.muted)) +
      '">Solo track</button>'
  }
  options.innerHTML = html
  for (const el of all('#options input[type=range]')) {
    rangeFill(el)
    let editing = false
    el.oninput = () => {
      if (!editing) remember()
      editing = true
      c[el.id] = el.valueAsNumber
      el.previousElementSibling.textContent = el.value + el.dataset.unit
      rangeFill(el)
      if (el.id === 'volume' && c.muted) {
        c.muted = false
        control('#mute', 'Mute clip', 'Volume2')
        $('#mute').setAttribute('aria-pressed', false)
      }
      paint()
    }
    el.onchange = () => {
      editing = false
      timeline()
    }
  }
  for (const el of all('#options input[type=number]'))
    el.onchange = () => {
      const val = el.valueAsNumber
      if (
        !Number.isFinite(val) ||
        val < 0 ||
        val > +el.max + 0.0005 ||
        (el.id === 'start' && val >= c.end - 0.04) ||
        (el.id === 'end' && val <= c.start + 0.04)
      ) {
        notice('Choose a valid range inside this clip.')
        el.value = round(c[el.id])
        return
      }
      remember()
      c[el.id] = Math.min(val, +el.max)
      focus(p.selected, el.id === 'end' ? length(c) - 0.04 : 0)
    }
  $('#mute').onclick = () => {
    remember()
    c.muted = !c.muted
    render()
  }
  if (isAudio()) {
    $('#solo').onclick = () => {
      remember()
      const solo = $('#solo').getAttribute('aria-pressed') !== 'true'
      for (const a of p.clips) a.muted = solo && a !== c
      render()
    }
  } else {
    $('#ratio').onchange = (e) => {
      remember()
      p.ratio = e.target.value
      render()
    }
    for (const id of ['fit', 'fill', 'rotate', 'flip'])
      $('#' + id).onclick = () => {
        remember()
        if (id === 'rotate') c.rotate = (c.rotate + 90) % 360
        else if (id === 'flip') c.flip = !c.flip
        else {
          c.fit = id
          c.scale = id === 'fill' && Math.abs(c.asset.width / c.asset.height - ratio()) < 0.001 ? 120 : 100
          if (id === 'fill') notice('Zoom and drag the preview to position your crop.')
        }
        c.x = c.y = 0
        render()
      }
  }
  drawIcons()
}
function highlight() {
  for (const el of all('.scene')) el.classList.toggle('selected', +el.dataset.index === p.selected)
}
function timeline() {
  const d = duration()
  tracks.style.width = p.zoom * 100 + '%'
  $('.needle').setAttribute('aria-valuemax', round(d))
  $('.needle').hidden = !d
  const ruler = $('.ruler')
  ruler.replaceChildren()
  lanes.replaceChildren()
  if (!d) {
    lanes.style.height = ''
    lanes.innerHTML = '<button class="drop">Add media to the timeline</button>'
    $('.drop').onclick = () => picker.click()
    return
  }
  const width = tracks.clientWidth
  const step =
    [0.1, 0.25, 0.5, 1, 2, 3, 5, 10, 15, 20, 30, 60, 120, 300, 600].find((n) => (n * width) / d >= 66) ||
    Math.max(d / 8, 1)
  for (let t = 0; t < d - step * 0.35; t += step) {
    const tick = document.createElement('span')
    tick.style.left = (t / d) * 100 + '%'
    tick.textContent = step < 1 ? round(t) + 's' : stamp(t)
    ruler.append(tick)
  }
  ruler.style.backgroundSize = (step * width) / d / 5 + 'px 4px'
  for (const [i, c] of p.clips.entries()) {
    const item = document.createElement('div')
    item.className = 'scene'
    item.dataset.index = i
    item.tabIndex = 0
    item.setAttribute('role', 'button')
    item.setAttribute('aria-label', c.asset.name + ' · ' + round(length(c)) + ' seconds')
    item.style.left = (c.at / d) * 100 + '%'
    item.style.width = (length(c) / d) * 100 + '%'
    item.style.setProperty('--color', ['purple', 'teal', 'blue', 'orange'][i % 4])
    item.dataset.color = i % 4
    if (isAudio()) item.style.top = i * 62 + 'px'
    item.onkeydown = (e) => {
      if (e.key === 'Enter') focus(i)
    }
    const w = Math.max(1, Math.floor((width * length(c)) / d))
    if (!isAudio()) {
      const strip = document.createElement('div')
      strip.className = 'strip'
      const thumbs = c.asset.thumbs
      const count = Math.max(1, Math.round(w / 85))
      for (let j = 0; j < count; j++) {
        const img = document.createElement('img')
        img.src =
          thumbs[
            Math.min(
              thumbs.length - 1,
              Math.floor(((c.start + (length(c) * j) / count) / c.asset.duration) * thumbs.length),
            )
          ]
        img.draggable = false
        img.alt = ''
        strip.append(img)
      }
      item.append(strip)
    }
    const peaks = document.createElement('canvas')
    peaks.width = Math.min(6000, w)
    peaks.height = isAudio() ? 48 : 30
    wave(
      peaks.getContext('2d'),
      c,
      peaks.width,
      peaks.height,
      isAudio() ? ['#9368ff', '#249e99', '#5c8ce8', '#dc8732'][i % 4] : '#8965ee',
    )
    peaks.style.opacity = c.muted ? '.1' : Math.min(1, c.volume / 100)
    const name = document.createElement('span')
    name.textContent = c.asset.name
    item.append(peaks, name)
    for (const edge of ['start', 'end']) {
      const handle = document.createElement('div')
      handle.className = 'handle ' + edge
      handle.dataset.edge = edge
      handle.title = 'Drag to trim'
      item.append(handle)
    }
    lanes.append(item)
  }
  if (p.bed) {
    const bed = document.createElement('canvas')
    bed.className = 'backing'
    bed.width = Math.min(6000, width)
    bed.height = 32
    bed.title = 'Audio mix'
    const c = { ...p.bed, end: Math.min(d, p.bed.end) }
    wave(bed.getContext('2d'), c, (bed.width * length(c)) / d, 32, '#279e91')
    lanes.append(bed)
  }
  lanes.style.height = isAudio() ? p.clips.length * 62 + 'px' : p.bed ? '125px' : ''
  highlight()
  pointer()
}
function zoom(value) {
  p.zoom = clamp(value, 1, 6)
  $('#zoom').value = p.zoom
  rangeFill($('#zoom'))
  timeline()
  $('.scroll').scrollLeft = Math.max(
    0,
    (p.time / (duration() || 1)) * tracks.clientWidth - $('.scroll').clientWidth / 2,
  )
}
$('#zoom').oninput = (e) => zoom(+e.target.value)
$('#minus').onclick = () => zoom(p.zoom - 0.5)
$('#plus').onclick = () => zoom(p.zoom + 0.5)
let drag
tracks.onpointerdown = (e) => {
  if (!duration() || e.button !== 0) return
  e.preventDefault()
  pause()
  const el = e.target.closest('.scene'),
    edge = e.target.dataset.edge
  const x = e.clientX
  const t = ((x - tracks.getBoundingClientRect().left) * duration()) / tracks.clientWidth
  if (el) {
    p.selected = +el.dataset.index
    highlight()
    inspector()
    buttons()
  }
  const c = chosen()
  drag = { x, el, edge, c, from: p.selected, before: { ...c }, d: duration(), id: e.pointerId }
  tracks.setPointerCapture(e.pointerId)
  if (!edge) seek(t, !el)
  else seek(edge === 'start' ? c.at : c.at + length(c) - 0.04, false)
}
tracks.onpointermove = (e) => {
  if (!drag || drag.id !== e.pointerId) return
  const { x, el, edge, c, before, d } = drag
  const dx = e.clientX - x,
    change = (dx * d) / tracks.clientWidth
  const pos = ((e.clientX - tracks.getBoundingClientRect().left) * d) / tracks.clientWidth
  if (!el) return seek(pos)
  if (Math.abs(dx) < 4 && !drag.moving) return
  if (!drag.moving) {
    remember()
    drag.moving = true
    el.classList.add('moving')
  }
  if (edge) {
    c[edge] =
      edge === 'start'
        ? clamp(before.start + change, isAudio() ? Math.max(0, before.start - before.at) : 0, c.end - 0.05)
        : clamp(before.end + change, c.start + 0.05, c.asset.duration)
    el.style.width = (length(c) / d) * 100 + '%'
    if (edge === 'start') el.style.left = ((before.at + c.start - before.start) / d) * 100 + '%'
    if (isAudio() && edge === 'start') c.at = before.at + c.start - before.start
    $('#' + edge).value = round(c[edge])
    seek(c.at + (edge === 'end' ? length(c) - 0.04 : 0), false)
  } else if (isAudio()) {
    c.at = Math.max(0, before.at + change)
    el.style.left = (c.at / d) * 100 + '%'
    $('#at').value = round(c.at)
  } else {
    el.style.transform = 'translateX(' + dx + 'px)'
    drag.to = p.clips.indexOf(findAt(clamp(pos, 0, d)))
    for (const a of all('.scene')) a.classList.toggle('target', +a.dataset.index === drag.to && a !== el)
  }
}
tracks.onlostpointercapture = () => {
  if (!drag) return
  const { from, to, moving } = drag
  drag = null
  if (moving) {
    if (to != null) reorder(from, to)
    else focus(from)
  }
}
canvas.onpointerdown = (e) => {
  if (!chosen() || e.button !== 0) return
  const box = canvas.getBoundingClientRect()
  if (isAudio()) {
    pause()
    seek(chosen().at + ((e.clientX - box.left) / box.width) * length(chosen()))
    return
  }
  const c = active(),
    startX = c.x,
    startY = c.y
  let moved = false
  canvas.setPointerCapture(e.pointerId)
  canvas.onpointermove = (ev) => {
    const dx = ev.clientX - e.clientX,
      dy = ev.clientY - e.clientY
    if (!moved && Math.hypot(dx, dy) < 4) return
    if (!moved) remember()
    moved = true
    c.x = overflow[0] ? clamp(startX - (2 * dx * canvas.width) / box.width / overflow[0], -1, 1) : 0
    c.y = overflow[1] ? clamp(startY - (2 * dy * canvas.height) / box.height / overflow[1], -1, 1) : 0
    paint()
  }
  canvas.onlostpointercapture = () => {
    canvas.onpointermove = null
    if (!moved) toggle()
  }
}
function render() {
  layout()
  $('.studio').classList.toggle('audio', isAudio())
  for (const mode of ['video', 'audio']) $('#' + mode).setAttribute('aria-pressed', p === projects[mode])
  $('#empty').hidden = !!chosen()
  $('.screen').classList.toggle('loading', !chosen() && p.demo && !isAudio())
  $('.hint').hidden = !p.demo
  $('#empty').textContent = p.demo && !p.loaded ? 'Loading demo…' : 'Import media to start'
  canvas.hidden = !chosen()
  picker.accept = isAudio() ? 'audio/*,video/*' : 'video/*,.mkv,.mov'
  $('#snapshot').hidden = isAudio()
  $('#record').hidden = !isAudio()
  $('#mix').hidden = !isAudio()
  $('.bed').hidden = !p.bed
  $('.inspector h2').textContent = isAudio() ? 'Track settings' : 'Clip settings'
  ;[canvas.width, canvas.height] = isAudio() ? [1280, 720] : dimensions(1280)
  canvas.style.aspectRatio = canvas.width + '/' + canvas.height
  canvas.title = isAudio() ? 'Click to seek' : 'Click to play. Drag to reposition a crop.'
  $('#zoom').value = p.zoom
  rangeFill($('#zoom'))
  showAssets()
  inspector()
  buttons()
  timeline()
  seek(p.time, false)
  drawIcons()
}
new ResizeObserver(() => {
  if (!drag) timeline()
}).observe($('.scroll'))
window.addEventListener('keydown', (e) => {
  if (modal.open || e.target.closest('input,select,textarea')) return
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault()
    $(e.shiftKey ? '#redo' : '#undo').click()
  } else if (e.code === 'Space') {
    e.preventDefault()
    toggle()
  } else if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault()
    pause()
    seek(p.time + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / 30))
  } else if (e.key === 'Delete') $('#delete').click()
})
const mime = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  gif: 'image/gif',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
}
let worker,
  link,
  generation = 0
const primary = $('button.primary'),
  status = $('#status')
function stopExport() {
  generation++
  worker?.terminate()
  worker = null
  if (link) {
    URL.revokeObjectURL(link.href)
    link.remove()
    link = null
  }
  primary.hidden = false
  $('.fields').inert = false
  status.textContent = ''
}
function openModal(title, html, label, run) {
  stopExport()
  $('#title').textContent = title
  $('.fields').innerHTML = html
  primary.textContent = label
  primary.onclick = async () => {
    if (worker || $('.fields').inert) {
      stopExport()
      primary.textContent = label
      return
    }
    const id = ++generation
    $('.fields').inert = true
    primary.textContent = 'Cancel'
    status.textContent = 'Preparing…'
    function fail(error) {
      if (id !== generation) return
      stopExport()
      primary.textContent = label
      status.textContent = error
    }
    try {
      await run(id, fail)
    } catch (e) {
      fail(e.message)
    }
  }
  modal.showModal()
}
function complete(blob, ext) {
  worker?.terminate()
  worker = null
  primary.hidden = true
  status.textContent = 'Ready · ' + (blob.size / 1e6).toFixed(2) + ' MB'
  link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'silk-' + (isAudio() ? 'mix' : 'project') + '.' + ext
  link.className = 'primary'
  link.innerHTML = icon('Download') + 'Download ' + ext.toUpperCase()
  primary.after(link)
  drawIcons()
}
modal.onclose = stopExport
$('#close').onclick = () => modal.close()
$('#export').onclick = () => {
  if (busy || recorder) return notice('Finish importing or recording before export.')
  pause()
  const audioFormats = { wav: 'WAV · PCM', flac: 'FLAC · Lossless', m4a: 'M4A · AAC', ogg: 'Ogg · Opus' }
  const formats = isAudio()
    ? audioFormats
    : {
        mp4: 'MP4 · H.264',
        webm: 'WebM · VP9',
        mov: 'MOV · H.264',
        mkv: 'MKV · VP9',
        gif: 'GIF · 10 fps',
        ...audioFormats,
      }
  const base = isAudio() ? 0 : Math.max(p.assets[0].width, p.assets[0].height)
  const info = p.clips.length + (isAudio() ? ' tracks' : ' clips') + ' · ' + round(duration()) + ' seconds'
  const fields =
    '<p>' +
    info +
    '</p>' +
    select('Format', 'format', formats) +
    '<div class="video-fields">' +
    select('Resolution', 'resolution', {
      source: 'Source size',
      hd: '1080p',
      medium: '720p',
      small: '480p',
      tiny: '360p',
      custom: 'Custom size',
    }) +
    '<div id="custom-size" hidden>' +
    number('Longest side (px)', 'pixels', 1280, 8192) +
    '</div>' +
    select('Quality', 'quality', { high: 'High', medium: 'Balanced', compact: 'Compress · smaller file' }) +
    select('Frame rate', 'fps', { original: '30 fps', film: '24 fps', smooth: '60 fps' }) +
    '<label class="check"><input id="include" type="checkbox" checked>Include audio</label></div>'
  openModal(isAudio() ? 'Export mix' : 'Export timeline', fields, 'Export', async (id, fail) => {
    const ext = $('#format').value,
      audioOnly = !!audioFormats[ext]
    const fps = ext === 'gif' ? 10 : { original: 30, film: 24, smooth: 60 }[$('#fps').value]
    const res = {
      source: base,
      hd: 1920,
      medium: 1280,
      small: 854,
      tiny: 640,
      custom: Number($('#pixels').value),
    }[$('#resolution').value]
    if (!audioOnly && ext !== 'gif' && !(res >= 2 && res <= 8192 && Number.isInteger(res)))
      return fail('Choose a size between 2 and 8192 pixels.')
    const [width, height] = audioOnly ? [0, 0] : dimensions(ext === 'gif' ? 480 : res + (res % 2))
    const job = {
      clips: [],
      ext,
      mime: mime[ext],
      width,
      height,
      duration: duration(),
      fps,
      quality: $('#quality').value,
    }
    if (!audioOnly) job.clips = p.clips.map(({ asset, ...c }) => ({ ...c, file: asset.file }))
    const audioWanted = audioOnly || ($('#include').checked && ext !== 'gif')
    if (audioWanted && audioClips().some((c) => c.asset.unreadable && !c.muted))
      return fail('Cannot read an audio track. Mute that clip or turn off audio.')
    if (audioWanted && audioClips().some((c) => c.asset.buffer && !c.muted && c.volume)) {
      status.textContent = 'Mixing audio…'
      const result = await mix(audioClips(), duration())
      if (id !== generation) return
      job.samples = [result.getChannelData(0), result.getChannelData(1)]
    } else if (audioOnly) return fail('No audible tracks. Unmute a track or add audio first.')
    if (id !== generation) return
    worker = new Worker('/process.js', { type: 'module' })
    worker.onmessage = ({ data }) => {
      if (data.error) fail(data.error)
      else if (data.blob) complete(data.blob, ext)
      else status.textContent = data.status
    }
    worker.onerror = () => fail('Could not load the export worker. Reload and try again.')
    worker.postMessage(job, job.samples?.map((a) => a.buffer) || [])
  })
  const update = () => {
    const ext = $('#format').value
    $('.video-fields').hidden = !!audioFormats[ext] || ext === 'gif'
    status.textContent = ext === 'gif' ? 'GIF exports use a 480 px canvas without audio.' : ''
    primary.textContent = 'Export ' + ext.toUpperCase()
  }
  $('#resolution').onchange = (e) => ($('#custom-size').hidden = e.target.value !== 'custom')
  $('#format').onchange = update
  update()
}
render()
loadDemo()
