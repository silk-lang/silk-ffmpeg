import {
  createElement,
  ShieldCheck,
  ArrowUpRight,
  ArrowRight,
  Terminal,
  Copy,
  Check,
  CodeXml,
  Moon,
  Sun,
  ArrowLeftRight,
  Minimize2,
  Scaling,
  Crop,
  Scissors,
  AudioLines,
  Ellipsis,
  ChevronDown,
  RotateCw,
  VolumeX,
  Camera,
  Upload,
  FileVideo,
  Play,
  Pause,
  Film,
  Volume2,
  Maximize,
  RotateCcw,
  Download,
  X,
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
  Terminal,
  Copy,
  Check,
  CodeXml,
  Moon,
  Sun,
  ArrowLeftRight,
  Minimize2,
  Scaling,
  Crop,
  Scissors,
  AudioLines,
  Ellipsis,
  ChevronDown,
  RotateCw,
  VolumeX,
  Camera,
  Upload,
  FileVideo,
  Play,
  Pause,
  Film,
  Volume2,
  Maximize,
  RotateCcw,
  Download,
  X,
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

const video = document.createElement('video')
video.playsInline = true
video.muted = true
$('#frame').prepend(video)
const seek = $('.controls input')
const picker = $('#picker')
const status = $('#status')
const primary = $('.primary')
const fields = $('#options')
const mask = $('#mask')
const mime = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  mov: 'video/quicktime',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  gif: 'image/gif',
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
}
const titles = {
  Convert: 'Convert video',
  Compress: 'Compress video',
  Resize: 'Resize video',
  Crop: 'Crop video',
  Trim: 'Trim video',
  Audio: 'Extract audio',
  Mute: 'Remove audio',
  Rotate: 'Rotate video',
  Snapshot: 'Save frame',
  GIF: 'Create GIF',
}
const even = (n) => Math.max(2, Math.floor(n / 2) * 2)
const size = (n) => (n >= 1e6 ? (n / 1e6).toFixed(2) + ' MB' : Math.ceil(n / 1000) + ' KB')
const time = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
let tool = 'Convert',
  file,
  source,
  worker,
  download,
  generation = 0,
  ready = false
let choice, crop
function message(text = '', error = false) {
  status.classList.toggle('error', error)
  status.textContent = text
}

function updateTime() {
  const duration = video.duration || 0
  seek.value = video.currentTime
  seek.style.setProperty('--position', (100 * video.currentTime) / (duration || 1) + '%')
  $('time').textContent = time(video.currentTime) + ' / ' + time(Math.round(duration))
}
function togglePlay() {
  if (video.paused) video.play().catch(() => message('Playback unavailable in this browser.', true))
  else video.pause()
}
for (const id of ['#center', '#frame', '#play']) $(id).onclick = togglePlay
video.onplay = video.onpause = () => {
  $('#center').hidden = !video.paused
  control('#play', video.paused ? 'Play' : 'Pause', video.paused ? 'Play' : 'Pause')
}
video.ontimeupdate = updateTime
seek.oninput = () => {
  video.currentTime = Number(seek.value)
  updateTime()
  if (tool === 'Snapshot') clearResult()
}
$('#sound').onclick = () => {
  video.muted = !video.muted
  control('#sound', video.muted ? 'Unmute' : 'Mute', video.muted ? 'VolumeX' : 'Volume2')
}
$('#full').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen()
  else if ($('.player').requestFullscreen) $('.player').requestFullscreen()
  else video.webkitEnterFullscreen?.()
}

function loadFile(next) {
  video.pause()
  clearResult()
  if (source) URL.revokeObjectURL(source)
  source = URL.createObjectURL(next)
  ready = false
  file = next
  $('.info strong').textContent = file.name
  $('.info small').textContent = size(file.size)
  primary.disabled = true
  mask.hidden = true
  video.src = source
}
video.onloadedmetadata = () => {
  if (!video.videoWidth || !Number.isFinite(video.duration)) return video.onerror()
  ready = true
  seek.max = video.duration
  $('.info small').textContent = video.videoWidth + ' × ' + video.videoHeight + '  ·  ' + size(file.size)
  updateTime()
  settings()
}
video.onerror = () => {
  ready = false
  clearResult()
  message('Cannot preview this video. Choose another MP4 or WebM file.', true)
  primary.disabled = true
}
picker.accept = 'video/*,.mkv,.mov,.webm,.mp4'
$('.upload').onclick = () => picker.click()
picker.onchange = () => {
  if (picker.files[0]) loadFile(picker.files[0])
  picker.value = ''
}
for (const name of ['dragover', 'dragleave', 'drop'])
  window.addEventListener(name, (event) => {
    event.preventDefault()
    if (name === 'dragleave' && event.relatedTarget) return
    document.body.classList.toggle('dragging', name === 'dragover')
    if (name === 'drop' && event.dataTransfer.files[0]) loadFile(event.dataTransfer.files[0])
  })

function select(label, options, id = 'format') {
  return (
    '<div><label for="' +
    id +
    '">' +
    label +
    '</label><div class="select"><select id="' +
    id +
    '">' +
    Object.entries(options)
      .map(([key, text]) => '<option value="' + key + '">' + text + '</option>')
      .join('') +
    '</select>' +
    icon('ChevronDown') +
    '</div></div>'
  )
}
function segments(label, values, initial) {
  choice = initial
  return (
    '<fieldset><legend>' +
    label +
    '</legend><div class="segments">' +
    values.map((v) => '<button aria-pressed="' + (v === initial) + '">' + v + '</button>').join('') +
    '</div></fieldset>'
  )
}
function number(label, id, value, max, min = 0, step = 'any') {
  return `<div><label for="${id}">${label}</label><input type="number" required id="${id}" min="${min}" max="${max}" step="${step}" value="${value}"></div>`
}
const hint = (msg) => '<p class="hint">' + msg + '</p>'
const pair = (a, b) => '<div class="pair">' + a + b + '</div>'
const output = () =>
  select('Output format', { mp4: 'MP4', webm: 'WebM', mov: 'MOV', mkv: 'MKV' }, 'container')
function settings() {
  $('.settings h2').textContent = titles[tool]
  mask.hidden = true
  clearResult()
  const w = video.videoWidth,
    h = video.videoHeight
  switch (tool) {
    case 'Convert':
      fields.innerHTML =
        select('Output format', { webm: 'WebM', mp4: 'MP4', mov: 'MOV', mkv: 'MKV' }) +
        segments('Quality', ['Low', 'Medium', 'High'], 'High')
      if (file?.name.toLowerCase().endsWith('.webm')) $('#format').value = 'mp4'
      break
    case 'Compress':
      fields.innerHTML = segments('Compression', ['Light', 'Balanced', 'Strong'], 'Balanced') + output()
      break
    case 'Resize': {
      const width = even(w * 0.75)
      fields.innerHTML =
        pair(
          number('Width (px)', 'width', width, 8192, 2, 2),
          number('Height (px)', 'height', even((width * h) / w), 8192, 2, 2),
        ) + output()
      break
    }
    case 'Crop':
      fields.innerHTML =
        select('Aspect ratio', {
          square: '1:1 · Square',
          portrait: '9:16 · Portrait',
          classic: '4:3 · Classic',
          wide: '16:9 · Wide',
          social: '4:5 · Social',
        }) +
        '<div><label for="offset">Crop position</label><input id="offset" type="range" value="50"></div>' +
        output()
      updateCrop()
      break
    case 'GIF':
      fields.innerHTML =
        pair(
          number('Start (s)', 'start', 0, video.duration),
          number('End (s)', 'end', Math.min(3, video.duration), video.duration),
        ) +
        select('Longest side', { 480: '480 px', 320: '320 px', 640: '640 px' }) +
        hint('Loop up to 15 seconds at 10 frames per second.')
      $('#format').value = '480'
      break
    case 'Trim':
      fields.innerHTML =
        pair(
          number('Start (s)', 'start', 0, video.duration),
          number('End (s)', 'end', Math.floor(video.duration * 1000) / 1000, video.duration),
        ) + output()
      break
    case 'Audio':
      fields.innerHTML =
        select('Audio format', { wav: 'WAV · PCM', ogg: 'OGG · Opus', flac: 'FLAC · Lossless' }) +
        hint('Save the main audio track without the video.')
      break
    case 'Mute':
      fields.innerHTML =
        hint('Remove the audio track. Keep the original video without re-encoding it.') +
        hint('Output container · ' + originalType().toUpperCase())
      break
    case 'Rotate':
      fields.innerHTML = segments('Rotate clockwise', ['90°', '180°', '270°'], '90°') + output()
      break
    case 'Snapshot':
      video.pause()
      fields.innerHTML =
        select('Image format', { png: 'PNG', jpg: 'JPEG', webp: 'WebP' }) +
        hint('Pause or scrub the video to choose a frame. The image uses the original resolution.')
      break
  }
  if (['Compress', 'Resize', 'Trim', 'Rotate', 'Crop'].includes(tool) && originalType() === 'webm') {
    $('#container').value = 'webm'
  }
  drawIcons()
}
function updateCrop() {
  if (tool !== 'Crop' || !ready) return
  const w = video.videoWidth,
    h = video.videoHeight
  const ratio = { square: 1, portrait: 9 / 16, classic: 4 / 3, wide: 16 / 9, social: 4 / 5 }[
    $('#format').value
  ]
  const width = even(Math.min(w, h * ratio)),
    height = even(Math.min(h, w / ratio))
  const frac = $('#offset').value / 100
  const left = Math.round((w - width) * frac),
    top = Math.round((h - height) * frac)
  crop = { left, top, width, height }
  const frame = $('#frame')
  const scale = Math.min(frame.clientWidth / w, frame.clientHeight / h)
  Object.assign(mask.style, {
    left: (frame.clientWidth - w * scale) / 2 + left * scale + 'px',
    top: (frame.clientHeight - h * scale) / 2 + top * scale + 'px',
    width: width * scale + 'px',
    height: height * scale + 'px',
  })
  mask.hidden = false
}
new ResizeObserver(updateCrop).observe($('#frame'))
fields.onclick = (e) => {
  const b = e.target.closest('.segments button')
  if (!b) return
  choice = b.textContent
  for (const el of all('.segments button')) el.setAttribute('aria-pressed', el === b)
  clearResult()
}
fields.oninput = ({ target }) => {
  clearResult()
  if (tool === 'Crop') updateCrop()
  if ((tool === 'Trim' || tool === 'GIF') && target.validity.valid && target.type === 'number') {
    video.pause()
    video.currentTime = target.valueAsNumber
  }
  if (tool === 'Resize' && target.value && target.type === 'number') {
    const ratio = video.videoWidth / video.videoHeight
    if (target.id === 'width') $('#height').value = even(target.value / ratio)
    else $('#width').value = even(target.value * ratio)
  }
}
function menu(open) {
  $('#extras').hidden = !open
  $('#more').setAttribute('aria-expanded', open)
}
$('#more').onclick = () => menu($('#extras').hidden)
document.addEventListener('click', (e) => {
  if (!e.target.closest('#more')) menu(false)
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') menu(false)
})
for (const b of all('[data-tool]'))
  b.onclick = () => {
    tool = b.dataset.tool
    for (const el of all('[data-tool]')) el.setAttribute('aria-pressed', el === b)
    $('#more').setAttribute('aria-pressed', $('#extras').contains(b))
    settings()
  }
$('#reset').onclick = settings

function originalType() {
  const ext = file?.name.split('.').pop().toLowerCase()
  return ['webm', 'mov', 'mkv'].includes(ext) ? ext : 'mp4'
}
function clearResult() {
  generation++
  worker?.terminate()
  worker = null
  if (download) URL.revokeObjectURL(download.href)
  download?.remove()
  download = null
  if (ready || !file) message()
  primary.disabled = !ready
  primary.className = 'primary'
  primary.innerHTML = titles[tool] + icon('ArrowRight')
  drawIcons()
}
function complete(blob, ext) {
  worker?.terminate()
  worker = null
  download = document.createElement('a')
  download.href = URL.createObjectURL(blob)
  download.download = file.name.replace(/\.[^.]+$/, '') + '-' + tool.toLowerCase() + '.' + ext
  download.className = 'primary'
  download.innerHTML = icon('Download') + 'Download ' + ext.toUpperCase() + ' · ' + size(blob.size)
  primary.before(download)
  primary.className = 'secondary'
  primary.textContent = 'Start over'
  message()
  drawIcons()
}
function fail(error) {
  clearResult()
  message(error, true)
}
async function snapshot(id, ext) {
  video.pause()
  if (video.seeking) await new Promise((done) => video.addEventListener('seeked', done, { once: true }))
  if (generation !== id) return
  const canvas = document.createElement('canvas')
  canvas.width = video.videoWidth
  canvas.height = video.videoHeight
  canvas.getContext('2d').drawImage(video, 0, 0)
  canvas.toBlob(
    (blob) => {
      if (id !== generation) return
      if (!blob || blob.type !== mime[ext]) return fail('Image format unavailable. Try PNG.')
      complete(blob, ext)
    },
    mime[ext],
    0.95,
  )
}
primary.onclick = () => {
  if (worker || download) return clearResult()
  for (const field of all('#options input')) if (!field.reportValidity()) return
  const ext =
    tool === 'GIF' ? 'gif' : tool === 'Mute' ? originalType() : ($('#container') || $('#format')).value
  const job = { file, ext, tool, quality: choice, video: {}, mime: mime[ext] }
  switch (tool) {
    case 'Snapshot':
      return snapshot(++generation, ext).catch(() => fail('Could not capture this frame.'))
    case 'GIF': {
      const start = $('#start').valueAsNumber,
        end = $('#end').valueAsNumber
      if (end <= start || end - start > 15) return fail('Choose a range of up to 15 seconds.')
      const scale = $('#format').value / Math.max(video.videoWidth, video.videoHeight)
      job.gif = { start, end, width: even(video.videoWidth * scale), height: even(video.videoHeight * scale) }
      break
    }
    case 'Trim':
      job.trim = { start: $('#start').valueAsNumber, end: $('#end').valueAsNumber }
      if (job.trim.start >= job.trim.end) return fail('End time must be after start time.')
      break
    case 'Crop':
      job.video.crop = crop
      break
    case 'Compress':
      job.bitrate = Math.max(
        20000,
        Math.round(
          ((file.size * 8) / video.duration) * { Light: 0.72, Balanced: 0.45, Strong: 0.22 }[choice] - 96000,
        ),
      )
      job.video.forceTranscode = true
      break
    case 'Resize':
      job.video.width = $('#width').valueAsNumber
      job.video.height = $('#height').valueAsNumber
      job.video.fit = 'fill'
      break
    case 'Rotate':
      job.video.rotate = parseInt(choice)
      break
  }
  video.pause()
  worker = new Worker('/process.js', { type: 'module' })
  worker.onmessage = ({ data }) => {
    if (data.error) fail(data.error)
    else if (data.blob) complete(data.blob, ext)
    else message('Processing · ' + data.progress + '%')
  }
  worker.onerror = () => fail('Could not start the video worker. Try reloading the page.')
  worker.postMessage(job)
  primary.innerHTML = icon('X') + 'Cancel'
  message('Preparing export…')
  drawIcons()
}

settings()
fetch('/dolomites.mp4')
  .then((r) => {
    if (!r.ok) throw Error()
    return r.blob()
  })
  .then((blob) => {
    if (!file) loadFile(new File([blob], 'dolomites.mp4', { type: 'video/mp4' }))
  })
  .catch(() => {
    if (!file) message('Choose a video to get started.')
  })
