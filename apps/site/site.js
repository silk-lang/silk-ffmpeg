import {
  isSound as track,
  newTrack,
  busFor,
  buses,
  silenced,
  layoutAudio,
  freeLane,
  availableLane,
  mixerRow,
  updateMixer,
  nameFor,
} from './tracks.js'
import { workspace } from './workspace.js'
import { exportDialog, isAudioFormat } from './exports.js'
import { clipDuration as length, sourceTime } from './timing.js'
import { prepareSound } from './tempo.js'
import { openCrop } from './crop.js'
import { layoutVideo, layersAt, composite, maxDissolve } from './transitions.js'
import { context, master, readFile, filmstrip, schedule } from './media.js'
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
  Expand,
  Shrink,
  RotateCcw,
  Download,
  X,
  Undo2,
  Redo2,
  Trash2,
  FilePlus2,
  FolderOpen,
  ChevronDown,
  PanelTopClose,
  PanelTopOpen,
  Plus,
  Minus,
  Repeat2,
  SkipBack,
  SkipForward,
  Mic,
  Square,
  FlipHorizontal2,
  Image,
  Film,
  Monitor,
  Settings2,
  StepBack,
  StepForward,
  SlidersHorizontal,
  UnfoldHorizontal,
  Blend,
  Keyboard,
  Ellipsis,
  Crosshair,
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
  Expand,
  Shrink,
  RotateCcw,
  Download,
  X,
  Undo2,
  Redo2,
  Trash2,
  FilePlus2,
  FolderOpen,
  ChevronDown,
  PanelTopClose,
  PanelTopOpen,
  Plus,
  Minus,
  Repeat2,
  SkipBack,
  SkipForward,
  Mic,
  Square,
  FlipHorizontal2,
  Image,
  Film,
  Monitor,
  Settings2,
  StepBack,
  StepForward,
  SlidersHorizontal,
  UnfoldHorizontal,
  Blend,
  Keyboard,
  Ellipsis,
  Crosshair,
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

const presetRatios = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '4:5': 4 / 5, '4:3': 4 / 3, '21:9': 21 / 9 }
const fresh = () => ({
  assets: [],
  clips: [],
  audioTracks: [],
  videoTrack: newTrack(),
  selected: 0,
  time: 0,
  ratio: '16:9',
  custom: null,
  history: [],
  future: [],
  id: crypto.randomUUID(),
  name: 'Untitled',
  collapsed: false,
  outputs: [],
  zoom: 1,
  demo: false,
  loop: false,
})
let p = { ...fresh(), id: 'demo', name: 'Demo project', demo: true },
  playing = false,
  playback,
  clock,
  sounding = [],
  panel = 'clip',
  busy = false,
  recorder
// Keep the contiguous filmstrip first, followed by independently placed audio.
const videos = () => p.clips.filter((c) => !track(c))
const hasVideo = () => p.clips.some((c) => !track(c))
const waveView = () => p.collapsed || (!hasVideo() && p.clips.length > 0)
const chosen = () => p.clips[p.selected]
const isAudio = () => track(chosen())
const endTime = (c) => c.at + length(c)
const duration = () => p.clips.reduce((end, c) => Math.max(end, endTime(c)), 0)
const videoEnd = () => videos().reduce((end, c) => Math.max(end, endTime(c)), 0)
const findAt = (time) => videos().find((c) => c.at <= time && endTime(c) > time) || videos().at(-1)
const active = () => (waveView() ? chosen() : findAt(p.time))
const makeClip = (asset, at = 0) => ({
  asset,
  at,
  start: 0,
  speed: 1,
  keepPitch: true,
  end: asset.duration,
  volume: 100,
  pan: 0,
  fadeIn: 0,
  fadeOut: 0,
  muted: false,
  fit: 'fit',
  crop: null,
  videoIn: 0,
  videoOut: 0,
  dissolve: 0,
  scale: 100,
  x: 0,
  y: 0,
  rotate: 0,
  flip: false,
})
let noticeTimer
function notice(text, undo = false) {
  const el = $('.notice')
  el.textContent = text
  if (undo) {
    const action = document.createElement('button')
    action.textContent = 'Undo'
    action.onclick = () => $('#undo').click()
    el.append(action)
  }
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => ($('.notice').textContent = ''), 4200)
}
function snapshot() {
  return {
    assets: [...p.assets],
    custom: p.custom,
    audioTracks: p.audioTracks.map((b) => ({ ...b })),
    videoTrack: { ...p.videoTrack },
    clips: p.clips.map((c) => ({ ...c })),
    time: p.time,
    selected: p.selected,
    ratio: p.ratio,
  }
}
function remember(keepPlaying = false) {
  if (!keepPlaying) pause()
  library.changed()
  $('.notice').textContent = ''
  p.history.push(snapshot())
  const expired = p.history.length > 50 ? [p.history.shift()] : []
  if (expired.length || p.future.length) {
    const unused = [...expired, ...p.future]
    p.future = []
    const keep = retainedAssets(p)
    for (const a of new Set(unused.flatMap((s) => s.assets))) if (!keep.has(a)) releaseAsset(a)
  }
  buttons()
}
function restore(from, to) {
  if (!from.length) return
  pause()
  $('.notice').textContent = ''
  to.push(snapshot())
  Object.assign(p, from.pop())
  library.changed()
  render()
}
function layout() {
  for (const c of p.clips) {
    for (const key of ['fadeIn', 'fadeOut', 'videoIn', 'videoOut']) c[key] = Math.min(c[key], length(c))
  }
  layoutAudio(p)
  layoutVideo(videos())
  p.time = clamp(p.time, 0, duration())
}
function focus(index, offset = 0) {
  pause()
  p.selected = clamp(index, 0, Math.max(0, p.clips.length - 1))
  layout()
  p.time = chosen() ? chosen().at + clamp(offset, 0, Math.max(0, length(chosen()) - 0.001)) : 0
  render()
  const item = lanes.querySelector('.selected')
  if (item) {
    const area = timelineScroll.getBoundingClientRect(),
      row = item.getBoundingClientRect()
    if (row.bottom > area.bottom - 4) timelineScroll.scrollTop += row.bottom - area.bottom + 4
    else if (row.top < area.top + 30) timelineScroll.scrollTop += row.top - area.top - 30
  }
}
function buttons() {
  const c = chosen()
  $('#transitions').disabled = !c
  $('#transitions').hidden = isAudio() || waveView()
  $('#step-back').disabled = $('#step-forward').disabled = !c
  $('#undo').disabled = !p.history.length
  $('#redo').disabled = !p.future.length
  for (const id of ['play', 'prev', 'next', 'reset', 'export', 'duplicate', 'delete', 'snapshot'])
    $('#' + id).disabled = !c
  $('#left').disabled = !c || (isAudio() ? c.at === 0 : p.selected === 0)
  $('#right').disabled = !c || (!isAudio() && p.selected === videos().length - 1)
  $('#loop').setAttribute('aria-pressed', p.loop)
}
const playingBuses = new Map()
function clipMuted(c) {
  return c.muted || (!c.solo && p.clips.some((a) => a.solo))
}
function audioClips(live = false) {
  const solo = buses(p).some((b) => b.solo)
  return p.clips.map((c, i) => {
    const bus = busFor(p, c),
      busMuted = silenced(bus, solo)
    return {
      ...c,
      bus,
      busMuted,
      muted: clipMuted(c) || (!live && (busMuted || !bus.volume)),
      fadeIn: Math.max(c.fadeIn, c.overlap || 0),
      fadeOut: Math.max(c.fadeOut, p.clips[i + 1]?.overlap || 0),
    }
  })
}
function refreshMix() {
  const solo = buses(p).some((b) => b.solo)
  for (const [bus, { gain, stereo }] of playingBuses) {
    gain.gain.setTargetAtTime(silenced(bus, solo) ? 0 : bus.volume / 100, context.currentTime, 0.01)
    stereo.pan.setTargetAtTime(bus.pan / 100, context.currentTime, 0.01)
  }
  for (const row of all('.mixer-row')) {
    const bus = +row.dataset.lane < 0 ? p.videoTrack : p.audioTracks[+row.dataset.lane]
    updateMixer(row, bus, solo)
  }
  for (const el of lanes.querySelectorAll('.scene')) {
    const c = p.clips[+el.dataset.index]
    const dimmed = clipMuted(c) || silenced(busFor(p, c), solo) || !busFor(p, c).volume
    el.querySelector('canvas').style.opacity = dimmed ? '.1' : Math.min(1, c.volume / 100)
  }
}
function editTrack(bus, index) {
  pause()
  const count = p.clips.filter((c) => busFor(p, c) === bus).length
  const range = (key, label, min, max) =>
    '<label>' +
    label +
    '<output id="' +
    key +
    '-display"></output><input type="range" id="' +
    key +
    '" min="' +
    min +
    '" max="' +
    max +
    '"></label>'
  openModal(
    'Track settings',
    '<div class="track-form"><label>Track name<input type="text" id="track-name" maxlength="48"></label>' +
      range('track-volume', 'Volume', 0, 200) +
      range('track-pan', 'Pan', -100, 100) +
      '<p>These settings apply to every clip on this track. Each clip keeps its own level and fades.</p>' +
      (index < 0 ? '' : '<button id="remove-track">' + icon('Trash2') + 'Remove track</button>') +
      '</div>',
    'Apply',
    () => {
      remember()
      bus.name = $('#track-name').value.trim()
      bus.volume = $('#track-volume').valueAsNumber
      bus.pan = $('#track-pan').valueAsNumber
      modal.close()
      render()
    },
  )
  const name = $('#track-name')
  name.value = bus.name
  name.placeholder = nameFor(newTrack(), index)
  name.focus()
  for (const [key, value] of [
    ['track-volume', bus.volume],
    ['track-pan', bus.pan],
  ]) {
    const range = $('#' + key)
    range.value = value
    range.oninput = () => {
      const v = range.valueAsNumber
      $('#' + key + '-display').textContent =
        key === 'track-volume'
          ? v + '%'
          : v === 0
            ? 'Center'
            : Math.abs(v) + '% ' + (v < 0 ? 'left' : 'right')
      rangeFill(range)
    }
    range.oninput()
  }
  if (index >= 0)
    $('#remove-track').onclick = () => {
      if (count && !confirm('Remove this track and its clips? The source files will stay in the library.'))
        return
      remember()
      const selected = chosen()
      p.audioTracks.splice(index, 1)
      p.clips = p.clips.filter((c) => !track(c) || c.lane !== index)
      for (const c of p.clips) if (track(c) && c.lane > index) c.lane--
      p.selected = Math.max(0, p.clips.indexOf(selected))
      modal.close()
      render()
      notice('Track removed.', true)
    }
  drawIcons()
}
function addHeader(bus, index, height) {
  const row = mixerRow({
    bus,
    index,
    height,
    icon,
    edit: () => editTrack(bus, index),
    toggle: (key) => {
      remember(true)
      bus[key] = !bus[key]
      if (bus[key]) bus[key === 'solo' ? 'muted' : 'solo'] = false
      refreshMix()
    },
    volume: (value, start) => {
      if (start) remember(true)
      bus.volume = value
      library.changed()
      refreshMix()
    },
  })
  $('.mixer').append(row)
}
$('#add-track').setAttribute('aria-label', 'Add audio track')
$('#add-track').title = 'Add audio track'
$('#add-track').onclick = () => {
  if (busy || recorder) return notice('Finish importing or recording first.')
  remember()
  p.audioTracks.push(newTrack())
  timeline()
  timelineScroll.scrollTop = timelineScroll.scrollHeight
  syncMixerScroll()
}
function changeProject(project) {
  pause()
  $('.notice').textContent = ''
  p = project
  panel = 'clip'
  render()
  if (p.demo && !p.loaded) loadDemo()
}
$('#collapse').onclick = () => {
  pause()
  p.collapsed = !p.collapsed
  panel = p.collapsed ? 'sound' : 'clip'
  library.changed()
  render()
}
function separateAudio() {
  const c = chosen()
  if (!c?.asset.buffer || track(c)) return notice('This clip has no readable audio.')
  remember()
  const sound = {
    ...c,
    fadeIn: Math.max(c.fadeIn, c.overlap || 0),
    fadeOut: Math.max(c.fadeOut, p.clips[p.selected + 1]?.overlap || 0),
  }
  p.clips.push({ ...sound, audioOnly: true, muted: false, dissolve: 0, overlap: 0, videoIn: 0, videoOut: 0 })
  c.muted = true
  c.solo = false
  focus(p.clips.length - 1, p.time - c.at)
  notice('Audio moved to its own track. The original clip is muted.', true)
}

$('#undo').onclick = () => restore(p.history, p.future)
$('#redo').onclick = () => restore(p.future, p.history)
$('#loop').onclick = () => {
  p.loop = !p.loop
  library.changed()
  buttons()
}
$('#duplicate').onclick = () => {
  remember()
  const c = chosen()
  if (p.clips[p.selected + 1]) p.clips[p.selected + 1].dissolve = 0
  p.clips.splice(p.selected + 1, 0, { ...c, at: c.at + length(c), dissolve: 0 })
  focus(p.selected + 1)
}
for (const [key, label] of Object.entries({
  split: 'Split at playhead (S)',
  duplicate: 'Duplicate clip (Ctrl / ⌘ D)',
  delete: 'Delete clip (Backspace)',
  transitions: 'Fades and transitions',
})) {
  const control = $('#' + key)
  control.title = label
  control.setAttribute('aria-label', label)
}
$('#delete').onclick = () => {
  remember()
  const [removed] = p.clips.splice(p.selected, 1)
  if (p.clips[p.selected]) p.clips[p.selected].dissolve = 0
  focus(p.selected)
  notice('Deleted ' + removed.asset.name + ' from the timeline.', true)
}
$('#split').onclick = () => {
  const c = chosen(),
    cut = sourceTime(c, p.time)
  if (p.time <= c.at + 0.04 || p.time >= c.at + length(c) - 0.04)
    return notice('Move the playhead inside the selected clip first.')
  remember()
  p.clips.splice(p.selected + 1, 0, { ...c, start: cut, at: p.time, fadeIn: 0, videoIn: 0, dissolve: 0 })
  c.end = cut
  c.fadeOut = c.videoOut = 0
  focus(p.selected + 1)
}
function reorder(from, to) {
  if (from !== to) {
    for (const i of [from, from + 1, to + (to > from ? 1 : 0)]) if (p.clips[i]) p.clips[i].dissolve = 0
  }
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
  p.clips[p.selected] = {
    ...makeClip(chosen().asset, chosen().at),
    audioOnly: chosen().audioOnly,
    lane: chosen().lane,
  }
  focus(p.selected)
}
function append(asset, place) {
  remember()
  const clip = insertAsset(asset, place)
  focus(p.clips.indexOf(clip))
}

function retainedAssets(project) {
  return new Set([project, ...project.history, ...project.future].flatMap((state) => state.assets))
}
function releaseAsset(asset) {
  if (!asset.video) return
  URL.revokeObjectURL(asset.video.src)
  for (const video of [asset.video, asset.secondary])
    if (video) {
      video.onseeked = video.onloadeddata = null
      video.pause()
      video.removeAttribute('src')
      video.load()
    }
}
function removeAsset(asset) {
  const count = p.clips.filter((c) => c.asset === asset).length
  if (
    count &&
    !confirm(
      'Remove ' +
        asset.name +
        ' from the library and ' +
        count +
        ' timeline clip' +
        (count === 1 ? '' : 's') +
        '? Your original file is safe.',
    )
  )
    return
  remember()
  const selected = chosen()
  p.assets = p.assets.filter((a) => a !== asset)
  p.clips = p.clips.filter((c, i, list) => {
    if (list[i - 1]?.asset === asset) c.dissolve = 0
    return c.asset !== asset
  })
  const index = p.clips.indexOf(selected)
  focus(index < 0 ? p.selected : index, index < 0 ? 0 : p.time - selected.at)
  notice('Removed ' + asset.name + '.', true)
}
function showAssets() {
  const scroller = $('.assets')
  const { scrollTop, scrollLeft } = scroller
  scroller.replaceChildren()
  for (const asset of p.assets) {
    const row = document.createElement('div')
    row.className = 'asset-row'
    row.asset = asset
    const b = document.createElement('button')
    b.className = 'asset'
    attachAssetDrag(b, asset)
    b.innerHTML = '<div class="thumb"></div><span><b></b><small></small></span>'
    b.querySelector('b').textContent = asset.name
    b.querySelector('small').textContent = stamp(Math.round(asset.duration))
    if (asset.thumbs.length) b.firstChild.style.backgroundImage = 'url(' + asset.thumbs[0] + ')'
    else b.firstChild.innerHTML = icon('AudioLines')
    b.onclick = () => {
      const index = p.clips.findIndex((c) => c.asset === asset)
      if (index === -1) append(asset)
      else focus(index, length(p.clips[index]) / 2)
    }
    row.append(
      b,
      tool('Plus', 'Add ' + asset.name + ' to timeline', () => append(asset)),
      tool('X', 'Remove ' + asset.name + ' from library', () => removeAsset(asset)),
    )
    scroller.append(row)
  }
  scroller.scrollTop = scrollTop
  scroller.scrollLeft = scrollLeft
}
function tool(symbol, label, action) {
  const button = document.createElement('button')
  button.title = label
  button.setAttribute('aria-label', label)
  button.innerHTML = icon(symbol)
  button.onclick = action
  return button
}
function decorateScene(item, c, i) {
  const more = tool('Ellipsis', 'Clip actions for ' + c.asset.name, () => showMenu(item, i))
  more.className = 'more'
  item.append(more)
  item.oncontextmenu = (e) => {
    e.preventDefault()
    showMenu(item, i, e.clientX, e.clientY)
  }
  for (const [edge, value] of [
    ['in', track(c) || waveView() ? c.fadeIn : c.videoIn],
    ['out', track(c) || waveView() ? c.fadeOut : c.videoOut],
  ]) {
    if (!value) continue
    const shade = document.createElement('div')
    shade.className = 'fade-shade ' + edge
    shade.style.width = Math.min(100, (100 * value) / length(c)) + '%'
    item.append(shade)
  }
}
function decorateTimeline(container) {
  videos().forEach((c, i) => {
    if (!i) return
    const join = tool(
      'Blend',
      c.overlap ? 'Edit ' + round(c.overlap) + ' s crossfade' : 'Add transition',
      () => {
        pause()
        p.selected = i
        seek(c.at + c.overlap / 2, false)
        highlight()
        buttons()
        tab('fade')
        if (!matchMedia('(pointer:coarse)').matches) $('#dissolve-value')?.select()
      },
    )
    join.className = 'join'
    join.setAttribute('aria-pressed', !!c.overlap)
    join.style.left = timeToPercent(c.at + c.overlap / 2) + '%'
    if (c.overlap) {
      const band = document.createElement('div')
      band.className = 'overlap'
      band.style.left = timeToPercent(c.at) + '%'
      band.style.width = timeToPercent(c.overlap) + '%'
      container.append(band)
    }
    container.append(join)
  })
}
function closeMenu() {
  $('.clip-menu')?.remove()
}
function showMenu(item, index, x, y) {
  closeMenu()
  pause()
  p.selected = index
  const c = chosen()
  if (p.time < c.at || p.time >= c.at + length(c)) seek(c.at + length(c) / 2, false)
  highlight()
  inspector()
  buttons()
  pointer()
  const menu = document.createElement('div')
  menu.className = 'clip-menu'
  const rect = item.querySelector('.more').getBoundingClientRect()
  const actions = [
    ['Scissors', 'Split at playhead', 'split'],
    ['CopyPlus', 'Duplicate', 'duplicate'],
  ]
  if (!isAudio() && c.asset.buffer) actions.push(['AudioLines', 'Separate audio', separateAudio])
  if (!isAudio() && !waveView())
    actions.push(['Crop', 'Crop…', cropClip], ['Blend', 'Fades & transitions', () => tab('fade')])
  actions.push(['Trash2', 'Delete clip', 'delete'])
  for (const [symbol, label, action] of actions) {
    const b = tool(symbol, label, () => {
      closeMenu()
      if (typeof action === 'string') $('#' + action).click()
      else action()
    })
    b.append(label)
    if (typeof action === 'string') b.disabled = $('#' + action).disabled
    menu.append(b)
  }
  document.body.append(menu)
  drawIcons()
  menu.style.top = clamp(y || rect.bottom, 6, innerHeight - menu.offsetHeight - 6) + 'px'
  menu.style.left = clamp(x || rect.left, 6, innerWidth - menu.offsetWidth - 6) + 'px'
  menu.querySelector('button:enabled').focus({ preventScroll: true })
}
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('.clip-menu')) closeMenu()
})
document.addEventListener('focusin', (e) => {
  if (!e.target.closest('.clip-menu')) closeMenu()
})
window.addEventListener('resize', closeMenu)
window.addEventListener('scroll', closeMenu, true)

let pickerTarget
function chooseFiles(target) {
  pickerTarget = target
  picker.accept = target ? 'audio/*,.m4a,.flac,.opus' : 'video/*,audio/*,.mkv,.mov,.m4a,.flac,.opus'
  picker.click()
}
$('#import').onclick = $('#empty').onclick = () => chooseFiles()
picker.onchange = () => {
  importFiles([...picker.files], pickerTarget)
  pickerTarget = null
  picker.value = ''
}
function audioRowAt(y) {
  const offset = y - lanes.getBoundingClientRect().top - videoHeight()
  return clamp(Math.floor(offset / rowHeight), -1, p.audioTracks.length)
}
function targetAt(x, y) {
  const rect = timelineScroll.getBoundingClientRect()
  if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return
  const time = duration() ? round(clamp(timelineTime(x), 0, Math.min(trackSpan, 36000))) : 0
  const cut = videos().filter((c) => time >= c.at + length(c) / 2).length
  return { time, cut, lane: audioRowAt(y) }
}
function audioPosition(clip, place) {
  let at = place.time
  const preference = place.lane
  if (preference >= 0) {
    const edges = p.clips
      .filter((c) => track(c) && c !== clip && c.lane === preference)
      .flatMap((c) => [endTime(c), c.at - length(clip)])
    const closest = edges.filter((n) => n >= 0).sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0]
    if (Math.abs(closest - at) * pxPerSecond <= 6) at = closest
  }
  return { at, lane: availableLane(p, clip, preference, at) }
}
function previewDrop(place, asset, audio) {
  $('.drop-marker')?.remove()
  if (!place) return
  const marker = document.createElement('div')
  marker.className = 'drop-marker'
  let time = place.time,
    top = 0,
    height = videoHeight() || rowHeight
  if (audio) {
    const pos = asset ? audioPosition(makeClip(asset), place) : place
    const lane = pos.lane >= 0 ? pos.lane : p.audioTracks.length
    time = pos.at ?? time
    top = videoHeight() + rowHeight * lane
    height = rowHeight
    const fresh = lane >= p.audioTracks.length
    if (fresh) top = Math.max(0, top - rowHeight)
    marker.textContent =
      (fresh ? 'New track' : nameFor(p.audioTracks[lane], lane)) + ' · ' + preciseTime(time)
    marker.classList.add('sound-marker')
  } else {
    time = videos()[place.cut]?.at ?? videoEnd()
    marker.textContent = 'Insert video · ' + preciseTime(time)
  }
  const x = time * pxPerSecond
  marker.style.left = x + 'px'
  marker.style.top = top + 'px'
  marker.style.height = height - 5 + 'px'
  marker.dataset.label = marker.textContent
  marker.dataset.time = preciseTime(time)
  marker.textContent = ''
  marker.classList.toggle('from-right', x - timelineScroll.scrollLeft > timelineScroll.clientWidth / 2)
  lanes.append(marker)
}
function insertAsset(asset, place) {
  const clip = makeClip(asset)
  if (asset.video) {
    const index = place?.cut ?? videos().length
    if (p.clips[index]) p.clips[index].dissolve = 0
    p.clips.splice(index, 0, clip)
    if (place) place.cut = index + 1
  } else {
    if (place) Object.assign(clip, audioPosition(clip, place))
    else clip.at = p.time
    p.clips.push(clip)
    layoutAudio(p)
  }
  return clip
}
function attachAssetDrag(button, asset) {
  button.title = 'Drag ' + asset.name + ' to the timeline or click to select'
  let start, ghost
  function clear() {
    start = null
    ghost?.remove()
    ghost = null
    previewDrop()
    document.body.classList.remove('placing-media')
  }
  button.onpointerdown = (e) => {
    if (e.button !== 0 || busy || recorder || drag || !e.isPrimary) return
    start = { x: e.clientX, y: e.clientY, id: e.pointerId }
    button.setPointerCapture(e.pointerId)
  }
  button.onpointermove = (e) => {
    if (start?.id !== e.pointerId) return
    if (!ghost) {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 5) return
      pause()
      ghost = document.createElement('div')
      ghost.className = 'drag-asset'
      ghost.textContent = asset.name
      document.body.append(ghost)
      document.body.classList.add('placing-media')
    }
    ghost.style.left = clamp(e.clientX + 12, 4, innerWidth - ghost.offsetWidth - 6) + 'px'
    ghost.style.top = Math.max(4, e.clientY - 46) + 'px'
    const place = targetAt(e.clientX, e.clientY)
    previewDrop(place, asset, !asset.video)
    if (place) {
      const rect = timelineScroll.getBoundingClientRect()
      if (e.clientX < rect.left + 20) timelineScroll.scrollLeft -= 10
      if (e.clientX > rect.right - 20) timelineScroll.scrollLeft += 10
      if (e.clientY > rect.bottom - 10) timelineScroll.scrollTop += 8
      if (e.clientY < rect.top + 10) timelineScroll.scrollTop -= 8
    } else if (e.clientY > innerHeight - 45) window.scrollBy({ top: 20, behavior: 'instant' })
  }
  button.onpointerup = (e) => {
    if (start?.id !== e.pointerId || !ghost) return
    const place = targetAt(e.clientX, e.clientY)
    clear()
    // A captured pointer still produces a click, even when released off the button.
    const swallow = (e) => e.stopImmediatePropagation()
    button.addEventListener('click', swallow, { capture: true, once: true })
    setTimeout(() => button.removeEventListener('click', swallow, true), 0)
    if (place && p.assets.includes(asset)) append(asset, place)
  }
  button.onpointercancel = button.onlostpointercapture = clear
  button.onkeydown = (e) => {
    if (e.key === 'Escape' && start) {
      e.preventDefault()
      clear()
    }
  }
}
for (const event of ['dragover', 'dragleave', 'drop'])
  window.addEventListener(event, (e) => {
    if (!e.dataTransfer.types.includes('Files') && event !== 'dragleave') return
    e.preventDefault()
    if (event === 'dragleave' && e.relatedTarget) return
    const place = targetAt(e.clientX, e.clientY)
    document.body.classList.toggle('dragging', event === 'dragover' && !place)
    if (event === 'dragover') {
      e.dataTransfer.dropEffect = 'copy'
      previewDrop(place, null, e.dataTransfer.items[0]?.type.startsWith('audio/'))
    } else previewDrop()
    if (event === 'drop' && e.dataTransfer.files.length) importFiles([...e.dataTransfer.files], place)
  })
async function loadDemo() {
  const project = p
  project.loaded = true
  const files = ['dolomites.mp4', 'lake.mp4', 'sunset.mp4', 'alpine.mp3']
  try {
    const assets = await Promise.all(
      files.map(async (name) => {
        const r = await fetch('/' + name)
        if (!r.ok) throw Error('Demo unavailable')
        return readFile(
          new File([await r.blob()], name, { type: r.headers.get('Content-Type') }),
          name.endsWith('.mp3'),
        )
      }),
    )
    project.unavailable = false
    project.assets = assets
    project.clips = assets.map((a) => makeClip(a))
    for (const c of project.clips) if (c.asset.video) c.end = Math.min(c.end, 6)
    Object.assign(project.clips.at(-1), { volume: 28, fadeIn: 0.5, fadeOut: 1 })
    project.time = 2.4
    project.clips.forEach((c) => prepare(c.asset))
    if (project === p) render()
  } catch {
    project.loaded = false
    if (p === project) {
      project.unavailable = true
      render()
      notice('Import a file to start editing.')
    }
  }
}
function prepare(asset) {
  if (!asset.video) return
  asset.video.onseeked = () => {
    if (!waveView() && previewLayers().some((layer) => layer.clip.asset === asset)) paint()
  }
  filmstrip(asset)
    .then(() => {
      if (p.assets.includes(asset) && !drag) redrawWindow()
    })
    .catch(() => {})
}
async function importFiles(files, place) {
  if (busy || recorder || !files.length || $('dialog[open]')) return
  busy = true
  pause()
  $('#import span').textContent = 'Reading…'
  const assets = []
  const errors = []
  for (const file of files) {
    try {
      const audio =
        file.type.startsWith('audio/') || /\.(wav|mp3|flac|aac|m4a|oga|ogg|opus|aiff)$/i.test(file.name)
      assets.push(await readFile(file, audio))
    } catch (e) {
      errors.push(e.message)
    }
  }
  if (assets.length) {
    if (!place && assets.every((a) => !a.video)) {
      const empty = p.audioTracks.findIndex((_, i) => !p.clips.some((c) => track(c) && c.lane === i))
      if (empty !== -1) place = { lane: empty, time: p.time }
    }
    if (p.demo && place && p.loaded && p.assets.length) {
      try {
        await library.copyDemo()
      } catch {
        for (const a of assets) releaseAsset(a)
        busy = false
        $('#import span').textContent = 'Import media'
        return notice('Could not copy the demo. Start a new project and try again.')
      }
    }
    if (p.demo) {
      const templates = structuredClone(p.outputs)
      const name = assets[0].name.replace(/\.[^.]+$/, '') || 'Untitled'
      for (const o of templates) if (o.name === p.name) o.name = name
      library.create(name)
      p.outputs = templates.filter((o) => assets.some((a) => a.video) || isAudioFormat(o.format))
    }
    remember()
    const initialVideo = !hasVideo()
    p.assets.push(...assets)
    let first
    for (const a of assets) {
      prepare(a)
      const clip = insertAsset(a, place)
      first ||= clip
    }
    if (initialVideo && hasVideo()) {
      p.custom = null
      const a = videos()[0].asset,
        ratio = a.width / a.height
      p.ratio = Object.keys(presetRatios).find((k) => Math.abs(presetRatios[k] - ratio) < 0.01) || 'Original'
    }
    focus(p.clips.indexOf(first))
  }
  if (errors.length) notice(errors[0])
  else if (assets.some((a) => a.unreadable))
    notice('This browser cannot read the audio track. Only video was imported.')
  busy = false
  $('#import span').textContent = 'Import media'
}
function recordingLabel(recording) {
  const label = recording ? 'Stop recording' : 'Record'
  const button = $('#record')
  button.setAttribute('aria-label', label)
  button.title = label
  button.innerHTML = icon(recording ? 'Square' : 'Mic') + '<span>' + label + '</span>'
  button.classList.toggle('recording', recording)
  drawIcons()
}
recordingLabel(false)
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
    const place = { time: p.time, lane: -1 }
    recorder.ondataavailable = (e) => chunks.push(e.data)
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop())
      const type = recorder.mimeType
      recorder = null
      buttons()
      recordingLabel(false)
      importFiles([new File(chunks, 'Recording.' + (type.includes('mp4') ? 'm4a' : 'webm'), { type })], place)
    }
    recorder.start()
    $('#export').disabled = true
    recordingLabel(true)
  } catch {
    stream?.getTracks().forEach((t) => t.stop())
    recorder = null
    notice('Allow microphone access to record in this browser.')
  } finally {
    busy = false
  }
}

function ratio() {
  if (p.ratio === 'custom' && p.custom) return p.custom[0] / p.custom[1]
  const a = p.assets.find((a) => a.video)
  return presetRatios[p.ratio] || (a?.width ? a.width / a.height : 16 / 9)
}
const even = (n) => Math.max(2, Math.round(n / 2) * 2)
function dimensions(longest) {
  const r = ratio()
  return r >= 1 ? [even(longest), even(longest / r)] : [even(longest * r), even(longest)]
}
function projectSize() {
  if (p.ratio === 'custom' && p.custom) return p.custom
  const a = p.assets.find((a) => a.video)
  return dimensions(a?.width ? Math.max(a.width, a.height) : 1920)
}
const sizeFields = (w, h) =>
  '<div class="pair">' +
  number('Width (px)', 'width', w, 8192) +
  number('Height (px)', 'height', h, 8192) +
  '</div>'
function readSize() {
  const size = [$('#width').valueAsNumber, $('#height').valueAsNumber]
  if (size.some((n) => !Number.isInteger(n) || n < 2 || n > 8192 || n % 2))
    throw Error('Use even dimensions between 2 and 8192 pixels.')
  return size
}
function canvasSettings() {
  pause()
  $('#ratio').value = p.ratio
  openModal(
    'Canvas size',
    sizeFields(...projectSize()) +
      '<p>Applies to all clips. Fit keeps the full picture. Fill covers the canvas. Both preserve proportions.</p>',
    'Apply size',
    () => {
      const size = readSize()
      remember()
      p.ratio = 'custom'
      p.custom = size
      modal.close()
      render()
    },
  )
}
$('#canvas-size').onclick = canvasSettings
$('#ratio').onchange = (e) => {
  if (e.target.value === 'custom') return canvasSettings()
  remember()
  p.ratio = e.target.value
  render()
}

function wave(g, c, w, h, color) {
  const { peaks, buffer } = c.asset
  if (!peaks?.length || !w) return
  const density = peaks.length / (buffer?.duration || c.asset.duration)
  const start = c.start * density
  const rate = ((c.end - c.start) * density) / w
  g.fillStyle = color
  for (let x = 0; x < w; x += 3) {
    const end = Math.min(peaks.length, Math.ceil(start + (x + 3) * rate))
    let peak = 0
    for (let i = Math.floor(start + x * rate); i < end; i++) peak = Math.max(peak, peaks[i])
    const height = Math.max(1, Math.round(peak * h * 0.97))
    g.fillRect(x, Math.floor((h - height) / 2), 2, height)
  }
}
function paint() {
  const c = active()
  if (!c) return
  if (waveView()) {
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
    wave(ctx, { ...c, start: 0, end: c.asset.duration }, w, h * 0.64, '#a88bff')
    const unit = w / c.asset.duration
    const x = (c.start + clamp(p.time - c.at, 0, length(c)) * c.speed) * unit
    ctx.fillStyle = '#161429bd'
    ctx.fillRect(0, 0, c.start * unit, h * 0.64)
    ctx.fillRect(c.end * unit, 0, w, h * 0.64)
    ctx.fillStyle = '#7654f84a'
    ctx.fillRect(c.start * unit, 0, x - c.start * unit, h * 0.64)
    ctx.fillStyle = 'white'
    ctx.fillRect(x, 0, 3, h * 0.64)
    ctx.restore()
    ctx.font = '24px Plex'
    ctx.fillText('TRACK ' + (p.selected + 1) + '   /   ' + stamp(length(c)), 38, h - 42)
  } else paintVideo(ctx)
}
function previewLayers() {
  if (drag?.edge && !track(drag.c)) {
    const c = drag.c
    return [{ clip: c, alpha: 1, time: drag.edge === 'start' ? c.start : Math.max(c.start, c.end - 0.001) }]
  }
  return layersAt(videos(), p.time)
}
// A split or duplicate can have two independent source positions at one cut.
function previewVideos(layers) {
  const videos = new Map()
  const shared = layers.length === 2 && layers[0].clip.asset === layers[1].clip.asset
  const primary = layers.some((l) => l.clip === chosen()) ? chosen() : layers[0]?.clip
  for (const { clip } of layers) {
    const a = clip.asset
    if (shared && clip !== primary) {
      if (!a.secondary) {
        const v = (a.secondary = a.video.cloneNode())
        v.muted = true
        v.onseeked = a.video.onseeked
        v.onloadeddata = () => {
          if (!waveView() && p.assets.includes(a)) sync()
        }
      }
      videos.set(clip, a.secondary)
    } else videos.set(clip, a.video)
  }
  return videos
}
function paintVideo(target) {
  const layers = previewLayers(),
    videos = previewVideos(layers)
  return composite(target, layers, (clip) => {
    const v = videos.get(clip)
    return v.readyState >= 2 && !v.seeking ? v : null
  })
}
function sync() {
  if (!chosen()) return
  if (!waveView()) {
    const layers = previewLayers(),
      videos = previewVideos(layers)
    const used = new Set(videos.values())
    for (const a of p.assets)
      for (const v of [a.video, a.secondary]) if (v && !v.paused && !used.has(v)) v.pause()
    for (const { clip, time } of layers) {
      const v = videos.get(clip)
      if (v.playbackRate !== clip.speed) v.playbackRate = clip.speed
      if ((!playing || !v.seeking) && Math.abs(v.currentTime - time) > (playing ? 0.15 : 0.0005))
        v.currentTime = time
      if (playing && v.paused) v.play().catch(() => {})
    }
  }
  paint()
}
function preciseTime(seconds) {
  const centiseconds = Math.round(seconds * 100)
  return stamp(centiseconds / 100) + '.' + String(centiseconds % 100).padStart(2, '0')
}
function pointer() {
  $('time b').textContent = preciseTime(p.time)
  $('time span').textContent = ' / ' + preciseTime(duration())
  $('time').title = 'Go to time · ' + preciseTime(p.time) + ' / ' + preciseTime(duration())
  updateNeedle()
  const c = chosen()
  $('#split').disabled = !c || p.time < c.at + 0.041 || p.time > c.at + length(c) - 0.041
  if ($('#trim-in')) {
    $('#trim-in').disabled = !c || p.time <= c.at || p.time > c.at + length(c) - 0.04
    $('#trim-out').disabled = !c || p.time < c.at + 0.04 || p.time >= c.at + length(c) - 0.001
  }
}
function seek(t, select = true) {
  p.time = clamp(t, 0, duration())
  if (
    !isAudio() &&
    select &&
    chosen() &&
    chosen() !== active() &&
    !layersAt(videos(), p.time).some((l) => l.clip === chosen())
  ) {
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
  playback?.abort()
  playingBuses.clear()
  $('.monitor').classList.remove('preparing')
  cancelAnimationFrame(clock)
  for (const s of sounding) s.stop()
  for (const a of p.assets) {
    a.video?.pause()
    a.secondary?.pause()
  }
  control('#play', 'Play', 'Play')
  sync()
}
async function toggle(until = Infinity) {
  if (typeof until !== 'number') until = Infinity
  if (playing) return pause()
  if (!duration() || $('dialog[open]')) return
  if (p.time >= duration() - 0.001) seek(0)
  const offset = p.time
  const controller = (playback = new AbortController())
  const { signal } = controller
  sounding = []
  playing = true
  control('#play', 'Pause', 'Pause')
  const timer = setTimeout(() => {
    if (!signal.aborted) $('.monitor').classList.add('preparing')
  }, 250)
  let start
  try {
    await context.resume()
    const clips = await prepareSound(context, audioClips(true), signal, offset)
    // Let the first frame finish seeking before the audio clock starts.
    const deadline = performance.now() + 2500
    while (!waveView() && !signal.aborted && !paintVideo(ctx) && performance.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, 30))
    signal.throwIfAborted()
    start = context.currentTime
    sounding = schedule(context, master, clips, offset, start, playingBuses)
    refreshMix()
  } catch (error) {
    if (!signal.aborted) {
      pause()
      notice(error.message)
    }
    return
  } finally {
    clearTimeout(timer)
    if (playback === controller) $('.monitor').classList.remove('preparing')
  }
  function tick() {
    const t = context.currentTime - start + offset
    if (t >= until) {
      pause()
      seek(until)
      return
    }
    if (t >= duration()) {
      pause()
      seek(duration())
      if (p.loop && until === Infinity) toggle()
      return
    }
    seek(t, until === Infinity)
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
  const index = videos().findIndex((c) => c.at > p.time + 0.001)
  if (index >= 0 && !isAudio()) focus(index, p.clips[index].overlap / 2)
  else seek(Math.min(duration(), ...p.clips.filter((c) => c.at > p.time + 0.001).map((c) => c.at)))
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
      const out = document.createElement('canvas')
      ;[out.width, out.height] = projectSize()
      for (let tries = 0; !paintVideo(out.getContext('2d')); tries++) {
        if (tries >= 100) return fail('Frame unavailable. Try seeking again.')
        await new Promise((resolve) => setTimeout(resolve, 40))
        if (generation !== id) return
      }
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
    (Array.isArray(values) ? values : Object.entries(values))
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
function rangeFill(input) {
  input.style.setProperty('--fill', (100 * (input.value - input.min)) / (input.max - input.min || 1) + '%')
}
function tab(mode) {
  panel = mode
  inspector()
  pointer()
  if (matchMedia('(max-width:760px)').matches) $('.inspector').scrollIntoView({ block: 'nearest' })
}
for (const mode of ['clip', 'fade', 'sound']) $('#' + mode + '-tab').onclick = () => tab(mode)
$('#transitions').onclick = () => tab('fade')
function cropClip() {
  const c = chosen()
  pause()
  if (!previewLayers().some((l) => l.clip === c)) seek(c.at + length(c) / 2, false)
  openCrop(c, (crop, resize) => {
    remember()
    c.crop = crop
    if (resize) {
      Object.assign(c, { scale: 100, fit: 'fit', x: 0, y: 0 })
      const { width, height } = crop || c.asset
      p.custom = (c.rotate % 180 ? [height, width] : [width, height]).map(even)
      p.ratio = 'custom'
    }
    panel = 'clip'
    render()
  })
}
function setTrim(key, value) {
  const c = chosen()
  if (
    !Number.isFinite(value) ||
    value < 0 ||
    value > c.asset.duration + 0.0005 ||
    (key === 'start' && value > c.end - 0.04 * c.speed) ||
    (key === 'end' && value < c.start + 0.04 * c.speed)
  ) {
    notice('Choose a point inside the clip and keep at least 0.04 timeline seconds.')
    if ($('#' + key)) $('#' + key).value = round(c[key])
    return
  }
  remember()
  if (isAudio() && key === 'start') c.at = Math.max(0, c.at + (value - c.start) / c.speed)
  c[key] = Math.min(value, c.asset.duration)
  layout()
  seek(c.at + (key === 'end' ? length(c) - 0.001 : 0), false)
  timeline()
  buttons()
  if ($('#at')) $('#at').value = round(c.at)
  if ($('.pitch output')) $('.pitch output').textContent = round(length(c)) + ' s'
  if ($('#' + key)) $('#' + key).value = round(c[key])
  refreshDurations()
}
function trimHere(key) {
  const c = chosen()
  if (c) setTrim(key, sourceTime(c, p.time))
}
// Refresh linked controls in place. Replacing a focused input on blur can
// swallow a click on the next field or the Preview button.
function refreshDurations() {
  const c = chosen()
  for (const key of ['videoIn', 'videoOut', 'fadeIn', 'fadeOut', 'dissolve', 'dissolveNext']) {
    const range = $('#' + key)
    if (!range) continue
    const cross = key.startsWith('dissolve')
    const index = p.selected + Number(key === 'dissolveNext')
    const max = cross ? maxDissolve(videos(), index) : length(c)
    const value = cross ? p.clips[index].overlap : Math.min(c[key], max)
    const field = $('#' + key + '-value')
    field.max = round(max)
    range.max = max
    field.value = round(value)
    range.value = value
    rangeFill(range)
    const toggle = $('#' + key + '-enabled')
    if (toggle) toggle.checked = value > 0
  }
}
function inspector() {
  const c = chosen(),
    audio = isAudio() || waveView()
  $('.edit-tabs').hidden = audio || !c
  for (const row of all('.asset-row')) row.classList.toggle('current', row.asset === c?.asset)
  const title = $('.inspector h2')
  title.textContent = title.title = c?.asset.name || (audio ? 'Track settings' : 'Clip settings')
  for (const mode of ['clip', 'fade', 'sound'])
    $('#' + mode + '-tab').setAttribute('aria-pressed', panel === mode)
  if (!c) {
    options.innerHTML = '<p>Select a clip in the timeline to edit it.</p>'
    return
  }
  const trims =
    '<div class="pair trims">' +
    number('Trim in (s)', 'start', c.start, c.asset.duration) +
    number('Trim out (s)', 'end', c.end, c.asset.duration) +
    '</div>'
  const speedControls = `<div class="speed">
   <label for="speed">Speed</label>
   <select id="speed-preset" aria-label="Speed presets">${[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8].map((v) => `<option value="${v}">${v === 1 ? 'Normal' : v + '×'}</option>`).join('')}<option value="custom">Custom</option></select>
   <label class="value"><input id="speed" type="number" step="any" min="0.25" max="8" value="${c.speed}" title="0.25× to 8×">×</label>
   <div class="pitch" ${c.speed === 1 ? 'hidden' : ''}><label><input id="pitch" type="checkbox" ${c.keepPitch ? 'checked' : ''}> Keep pitch</label><output>${round(length(c))} s</output></div>
 </div>`
  const bindings = []
  function slider(label, key, min, max, unit = '', value = c[key], apply) {
    bindings.push({ key, min, apply })
    const toggle = apply
      ? `<input type="checkbox" id="${key}-enabled" aria-label="Enable ${label}" ${value ? 'checked' : ''}>`
      : ''
    return `<div class="adjust"><label for="${key}${apply ? '-enabled' : ''}">${toggle}${label}</label>
    <label class="value"><input type="number" id="${key}-value" min="${min}" max="${round(max)}" step="any" value="${round(value)}" aria-label="${label} ${unit}">${unit}</label>
    <input type="range" aria-label="${label}" id="${key}" min="${min}" max="${max}" step="${unit === 's' ? 0.01 : 1}" value="${value}"></div>`
  }
  let html = ''
  if (!audio && panel === 'clip') {
    const [w, h] = projectSize()
    html = `<div class="transform">
    <button id="crop" aria-pressed="${!!c.crop}">${icon('Crop')}${c.crop ? 'Edit crop' : 'Crop'}</button>
    <button id="rotate" aria-label="Rotate 90°" title="Rotate 90°">${icon('RotateCw')}</button>
    <button id="flip" aria-label="Mirror" title="Mirror" aria-pressed="${c.flip}">${icon('FlipHorizontal2')}</button>
    </div>
    <div class="sizing"><button id="fit" title="Show the entire picture" aria-pressed="${c.fit === 'fit'}">Fit</button>
    <button id="fill" title="Cover the canvas" aria-pressed="${c.fit === 'fill'}">Fill</button>
    <button id="center" aria-label="Center on canvas" title="Center on canvas">${icon('Crosshair')}</button></div>`
    html += slider('Scale', 'scale', 1, 500, '%')
    html +=
      '<div class="pair coords">' +
      number('X (px)', 'x', (c.x * w) / 100, w * 3) +
      number('Y (px)', 'y', (c.y * h) / 100, h * 3) +
      '</div>'
    html +=
      speedControls +
      trims +
      '<div class="trim-actions"><button id="trim-in">Set in here</button><button id="trim-out">Set out here</button></div>'
  } else if (!audio && panel === 'fade') {
    const index = p.selected
    const fade = (side, value) => {
      const incoming = side === 'videoIn'
      const next = p.clips[incoming ? index : index + 1]
      if (value && next) next.dissolve = 0
      c[side] = value
      layout()
      seek(c.at + (incoming ? value / 2 : length(c) - Math.max(0.001, value / 2)), false)
    }
    html += slider('Fade in from black', 'videoIn', 0, length(c), 's', c.videoIn, (v) => fade('videoIn', v))
    html += slider('Fade out to black', 'videoOut', 0, length(c), 's', c.videoOut, (v) => fade('videoOut', v))
    for (const i of [index, index + 1]) {
      if (!i || !videos()[i]) continue
      const target = p.clips[i]
      const key = i === index ? 'dissolve' : 'dissolveNext'
      html += slider(
        i === index ? 'Crossfade from previous' : 'Crossfade to next',
        key,
        0,
        maxDissolve(p.clips, i),
        's',
        target.overlap,
        (value) => {
          target.dissolve = value
          if (value) target.videoIn = p.clips[i - 1].videoOut = 0
          layout()
          seek(target.at + target.overlap / 2, false)
        },
      )
    }
    html +=
      '<button id="audition">' +
      icon('Play') +
      'Preview fade</button><p>' +
      (videos().length === 1
        ? 'Add another clip for a crossfade.'
        : 'Crossfades overlap picture and sound. Set a duration to 0 for a cut.') +
      '</p>'
  } else {
    if (audio)
      html +=
        (track(c)
          ? '<div class="pair routing"><label>Track<select id="clip-lane"></select></label>' +
            number('Position (s)', 'at', c.at, 36000) +
            '</div>'
          : '') +
        speedControls +
        trims
    html +=
      '<div class="volume"><button id="mute" aria-label="Mute clip" aria-pressed="' +
      c.muted +
      '">' +
      icon(c.muted ? 'VolumeX' : 'Volume2') +
      '</button>' +
      slider('Volume', 'volume', 0, 200, '%') +
      '</div>'
    html +=
      slider('Pan', 'pan', -100, 100) +
      slider('Fade in', 'fadeIn', 0, length(c), 's') +
      slider('Fade out', 'fadeOut', 0, length(c), 's')
    if (!track(c) && c.asset.buffer)
      html += '<button id="separate" class="soft">' + icon('AudioLines') + 'Separate audio</button>'
    if (p.clips.length > 1) html += '<button id="solo" aria-pressed="' + !!c.solo + '">Solo clip</button>'
  }
  options.innerHTML = html
  if ($('#clip-lane')) {
    const menu = $('#clip-lane')
    menu.onchange = () => {
      const next = Number(menu.value)
      if (next === c.lane) return
      if (!freeLane(p, c, next)) {
        menu.value = c.lane
        return notice('A clip already plays there. Choose another time or track.')
      }
      remember()
      if (next === p.audioTracks.length) p.audioTracks.push(newTrack())
      c.lane = next
      focus(p.selected, p.time - c.at)
    }
  }
  syncLanePicker()
  if ($('#speed')) {
    const preset = $('#speed-preset'),
      field = $('#speed')
    function displaySpeed() {
      preset.value = String(c.speed)
      if (!preset.value) preset.value = 'custom'
      field.value = c.speed
      $('.pitch').hidden = c.speed === 1
      $('.pitch output').textContent = round(length(c)) + ' s'
    }
    function changeSpeed(value) {
      if (!(value >= 0.25 && value <= 8)) {
        notice('Choose a speed from 0.25× to 8×.')
        return displaySpeed()
      }
      if (c.speed !== value) {
        const offset = (clamp(p.time - c.at, 0, length(c)) * c.speed) / value
        remember()
        c.speed = value
        layout()
        timeline()
        seek(c.at + Math.min(offset, Math.max(0, length(c) - 0.001)), false)
        refreshDurations()
        buttons()
      }
      displaySpeed()
    }
    displaySpeed()
    field.onchange = () => changeSpeed(field.valueAsNumber)
    preset.onchange = () => {
      if (preset.value === 'custom') {
        field.focus()
        field.select()
      } else changeSpeed(+preset.value)
    }
    $('#pitch').onchange = (e) => {
      remember()
      c.keepPitch = e.target.checked
    }
  }
  for (const { key, min, apply } of bindings) {
    const range = $('#' + key),
      field = $('#' + key + '-value')
    rangeFill(range)
    let changing = false
    function update(value) {
      if (!changing) remember()
      changing = true
      if (apply) apply(value)
      else c[key] = value
      if (key === 'volume' && c.muted) {
        c.muted = false
        control('#mute', 'Mute clip', 'Volume2')
        $('#mute').setAttribute('aria-pressed', false)
      }
      field.value = round(value)
      range.value = value
      rangeFill(range)
      paint()
      if (apply) timeline()
    }
    function commit() {
      library.changed()
      changing = false
      if (apply) refreshDurations()
      else if (key !== 'scale') timeline()
    }
    if (apply)
      $('#' + key + '-enabled').onchange = (e) => {
        update(e.target.checked ? Math.min(1, +range.max) : 0)
        commit()
      }
    range.oninput = () => update(range.valueAsNumber)
    range.onchange = commit
    field.onchange = () => {
      const value = field.valueAsNumber,
        max = Number(range.max)
      if (!Number.isFinite(value) || value < min || value > max + 0.0005) {
        field.value = range.value
        return notice('Enter a value between ' + min + ' and ' + round(max) + '.')
      }
      update(Math.min(value, max))
      commit()
    }
  }
  for (const key of ['start', 'end'])
    if ($('#' + key)) $('#' + key).onchange = (e) => setTrim(key, e.target.valueAsNumber)
  if ($('#at'))
    $('#at').onchange = (e) => {
      if (!e.target.value || !e.target.validity.valid) return (e.target.value = round(c.at))
      remember()
      c.at = e.target.valueAsNumber
      layoutAudio(p)
      timeline()
      seek(c.at)
      buttons()
    }
  if ($('#separate')) $('#separate').onclick = separateAudio
  if ($('#mute'))
    $('#mute').onclick = () => {
      remember()
      if (c.solo) c.solo = false
      c.muted = !c.muted
      render()
    }
  if ($('#solo'))
    $('#solo').onclick = () => {
      remember()
      const solo = $('#solo').getAttribute('aria-pressed') !== 'true'
      for (const a of p.clips) a.solo = solo && a === c
      if (solo) c.muted = false
      render()
    }
  if ($('#crop')) {
    $('#crop').onclick = cropClip
    $('#trim-in').onclick = () => trimHere('start')
    $('#trim-out').onclick = () => trimHere('end')
    for (const id of ['rotate', 'flip', 'fit', 'fill', 'center'])
      $('#' + id).onclick = () => {
        remember()
        if (id === 'rotate') c.rotate = (c.rotate + 90) % 360
        else if (id === 'flip') c.flip = !c.flip
        else {
          if (id !== 'center') {
            c.fit = id
            c.scale = 100
          }
          c.x = c.y = 0
        }
        render()
      }
    for (const [i, key] of ['x', 'y'].entries()) {
      const field = $('#' + key)
      field.min = -field.max
      field.onchange = () => {
        const size = projectSize()[i]
        if (!field.value || !field.validity.valid) return (field.value = round((c[key] * size) / 100))
        remember()
        c[key] = (field.valueAsNumber * 100) / size
        paint()
      }
    }
  }
  if ($('#audition'))
    $('#audition').onclick = () => {
      pause()
      const next = p.clips[p.selected + 1]
      const zones = [
        [c.at, c.overlap || c.videoIn],
        [c.at + length(c) - (next?.overlap || c.videoOut), next?.overlap || c.videoOut],
      ].filter(([, d]) => d)
      if (!zones.length) return notice('Check a fade or set its duration first.')
      const distance = ([start, d]) => Math.abs(p.time - start - d / 2)
      const [start, d] = zones.sort((a, b) => distance(a) - distance(b))[0]
      seek(start - 0.45, false)
      toggle(Math.min(start + d + 0.45, duration()))
    }
  drawIcons()
}

function highlight() {
  for (const el of all('.scene')) {
    const selected = +el.dataset.index === p.selected
    el.classList.toggle('selected', selected)
    el.setAttribute('aria-pressed', selected)
  }
}

// A project keeps the same time scale across edits. Only a deliberate zoom,
// Fit or a viewport resize changes the number of pixels occupied by a second.
const timelineScroll = $('.scroll')
let pxPerSecond = 1
let trackSpan = 1
let drag
function resetTimelineScale() {
  p.viewDuration = duration() || null
  p.zoom = 1
  timelineScroll.scrollLeft = 0
}
function fitTimeline() {
  resetTimelineScale()
  zoom(1)
}
function timeToPercent(t) {
  return (100 * t) / trackSpan
}
function updateNeedle() {
  const needle = $('.needle')
  const t = drag?.trimTime ?? p.time
  needle.style.left = t * pxPerSecond + 'px'
  needle.setAttribute('aria-valuenow', round(p.time))
  needle.setAttribute('aria-valuetext', round(p.time) + ' seconds')
  if (drag || !duration()) return
  const x = p.time * pxPerSecond
  const viewport = timelineScroll.clientWidth - 8
  const offset = x - timelineScroll.scrollLeft
  if (offset < 0 || offset > viewport + 1) timelineScroll.scrollLeft = x - viewport * (playing ? 0.1 : 0.5)
}

function drawRuler() {
  const ruler = $('.ruler')
  const step =
    [
      0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 3, 5, 10, 15, 20, 30, 60, 120, 300, 600,
      1200, 1800, 3600,
    ].find((n) => n * pxPerSecond >= 62) || Math.ceil(70 / pxPerSecond)
  const px = step * pxPerSecond
  ruler.style.backgroundSize = px / 5 + 'px 4px'
  ruler.replaceChildren()
  const from = Math.floor(timelineScroll.scrollLeft / px)
  const to = Math.min(
    Math.floor((tracks.clientWidth - 44) / px),
    from + Math.ceil(timelineScroll.clientWidth / px) + 1,
  )
  for (let i = from; i <= to; i++) {
    const tick = document.createElement('span')
    tick.style.left = i * px + 'px'
    tick.textContent = step < 1 ? round(i * step) + 's' : stamp(i * step)
    ruler.append(tick)
  }
}

// Anchor the bars and thumbnails to source pixels and clip their edges.
// Only allocate a visible window of a long recording, including overscan.
function drawSource(el, c, color) {
  const left = parseFloat(el.style.left)
  const sourceScale = pxPerSecond / c.speed
  const start = c.start * sourceScale
  const end = c.end * sourceScale
  const view = timelineScroll.clientWidth
  const first = Math.floor(Math.max(start, start + timelineScroll.scrollLeft - left - 120) / 3) * 3
  const last = Math.ceil(Math.min(end, start + timelineScroll.scrollLeft - left + view + 120) / 3) * 3
  const width = Math.max(0, last - first)
  const peaks = el.querySelector('canvas')
  peaks.style.left = first - start + 'px'
  peaks.width = width
  peaks.style.width = width + 'px'
  if (width)
    wave(
      peaks.getContext('2d'),
      { asset: c.asset, start: first / sourceScale, end: last / sourceScale },
      width,
      peaks.height,
      color,
    )
  const strip = el.querySelector('.strip')
  if (!strip) return
  const tile = matchMedia('(max-width:760px)').matches ? 72 : 94
  const origin = Math.floor(first / tile) * tile
  strip.style.left = origin - start + 'px'
  const count = width ? Math.ceil((last - origin) / tile) : 0
  while (strip.children.length > count) strip.lastChild.remove()
  for (let i = 0; i < count; i++) {
    const img = strip.children[i] || document.createElement('img')
    const thumbs = c.asset.thumbs
    const index = Math.floor(((origin + i * tile) * thumbs.length) / (c.asset.duration * sourceScale))
    const src = thumbs[Math.min(thumbs.length - 1, index)]
    if (img.src !== src) img.src = src
    if (!img.parentElement) {
      img.alt = ''
      img.draggable = false
      img.width = tile
      strip.append(img)
    }
  }
}
function redrawWindow() {
  drawRuler()
  for (const el of lanes.querySelectorAll('.scene')) {
    drawSource(el, p.clips[+el.dataset.index], el.dataset.ink)
  }
}
const rowHeight = 62
const videoHeight = () =>
  !hasVideo() ? 0 : waveView() ? rowHeight : matchMedia('(max-width:760px)').matches ? 70 : 94
function syncLanePicker() {
  const menu = $('#clip-lane')
  if (!menu || !isAudio()) return
  menu.replaceChildren(
    ...p.audioTracks.map((b, i) => new Option(nameFor(b, i), i)),
    new Option('+ New track', p.audioTracks.length),
  )
  menu.value = chosen().lane
}
function syncMixerScroll() {
  $('.mixer').style.transform = 'translateY(-' + timelineScroll.scrollTop + 'px)'
}
function drawRows() {
  const mixer = $('.mixer')
  mixer.replaceChildren()
  const height = videoHeight()
  $('.arrangement').classList.toggle('has-rows', !!height || !!p.audioTracks.length)
  if (height) addHeader(p.videoTrack, -1, height - 5)
  p.audioTracks.forEach((bus, i) => {
    addHeader(bus, i, rowHeight - 5)
    const empty = !p.clips.some((c) => track(c) && c.lane === i)
    const row = document.createElement(empty ? 'button' : 'div')
    row.className = 'audio-row' + (empty ? ' vacant' : '')
    row.dataset.lane = i
    row.style.top = height + i * rowHeight + 'px'
    if (empty) {
      row.innerHTML = '<span>' + icon('Plus') + 'Drop audio or choose a file</span>'
      row.setAttribute('aria-label', 'Add audio to ' + nameFor(bus, i))
      row.onclick = () => chooseFiles({ lane: i, time: p.time })
    }
    lanes.append(row)
  })
  syncMixerScroll()
  return height + p.audioTracks.length * rowHeight
}
// Keep the mixer aligned when scrolling over a track header.
$('.mixer-window').addEventListener(
  'wheel',
  (e) => {
    if (!e.deltaY || e.ctrlKey) return
    const before = timelineScroll.scrollTop
    timelineScroll.scrollTop += e.deltaY * (e.deltaMode === 1 ? 18 : 1)
    if (before !== timelineScroll.scrollTop) e.preventDefault()
  },
  { passive: false },
)
timelineScroll.onscroll = () => {
  syncMixerScroll()
  if (duration()) redrawWindow()
}
function timeline() {
  const d = duration()
  if (!d) resetTimelineScale()
  else p.viewDuration ||= d
  lanes.replaceChildren()
  syncLanePicker()
  const top = drawRows()
  lanes.style.height = top ? top - 5 + 'px' : ''
  const view = Math.max(1, timelineScroll.clientWidth - 8)
  pxPerSecond = (view * p.zoom) / (p.viewDuration || 1)
  trackSpan = Math.max(d, (p.viewDuration || 1) / p.zoom)
  tracks.style.width = Math.max(view, d * pxPerSecond) + 'px'
  $('.needle').setAttribute('aria-valuemax', round(d))
  $('.needle').hidden = !d
  if (!d) {
    $('.ruler').replaceChildren()
    refreshMix()
    drawIcons()
    if (top) return
    lanes.innerHTML = '<button class="drop">Add media to the timeline</button>'
    $('.drop').onclick = () => chooseFiles()
    return
  }
  for (const [i, c] of p.clips.entries()) {
    const item = document.createElement('div')
    item.className = track(c) ? 'scene sound-scene' : 'scene video-scene'
    item.dataset.index = i
    item.dataset.ink = track(c) ? ['#249e99', '#5c8ce8', '#dc8732', '#9368ff'][c.lane % 4] : '#8965ee'
    item.dataset.color = track(c) ? (c.lane + 1) % 4 : 0
    item.tabIndex = 0
    item.setAttribute('role', 'button')
    item.setAttribute('aria-label', c.asset.name + ' · ' + round(length(c)) + ' seconds')
    item.style.left = c.at * pxPerSecond + 'px'
    item.style.width = length(c) * pxPerSecond + 'px'
    if (track(c)) {
      item.dataset.lane = c.lane
      item.style.top = videoHeight() + rowHeight * c.lane + 'px'
    } else if (!waveView()) item.innerHTML = '<div class="strip"></div>'
    item.onkeydown = (e) => {
      if (e.target === item && e.key === 'Enter') {
        focus(i)
        lanes.querySelector('.selected')?.focus({ preventScroll: true })
      }
    }
    const peaks = document.createElement('canvas')
    peaks.height = track(c) || waveView() ? 48 : 30
    const name = document.createElement('span')
    name.textContent = (c.speed !== 1 ? c.speed + '× · ' : '') + c.asset.name
    item.append(peaks, name)
    for (const edge of ['start', 'end']) {
      const handle = document.createElement('div')
      handle.className = 'handle ' + edge
      handle.dataset.edge = edge
      handle.title = 'Drag to trim ' + (edge === 'start' ? 'in' : 'out')
      item.append(handle)
    }
    lanes.append(item)
    decorateScene(item, c, i)
  }
  refreshMix()
  if (!waveView()) decorateTimeline(lanes)
  highlight()
  pointer()
  redrawWindow()
  drawIcons()
}
function zoom(value) {
  const anchor = p.time * pxPerSecond - timelineScroll.scrollLeft
  library.changed()
  p.zoom = clamp(value, 1, Number($('#zoom').max))
  $('#zoom').value = p.zoom
  rangeFill($('#zoom'))
  timeline()
  timelineScroll.scrollLeft = p.time * pxPerSecond - clamp(anchor, 0, timelineScroll.clientWidth)
}
$('#zoom').oninput = (e) => zoom(+e.target.value)
$('#minus').onclick = () => {
  if (p.zoom <= 1 && p.viewDuration < duration()) fitTimeline()
  else zoom(p.zoom - 0.5)
}
$('#plus').onclick = () => zoom(p.zoom + 0.5)
$('#fit-timeline').onclick = fitTimeline

function timelineTime(x) {
  return (x - tracks.getBoundingClientRect().left) / pxPerSecond
}
function trimTip(text, x) {
  let tip = $('.trim-tip')
  if (!tip) {
    tip = document.createElement('div')
    tip.className = 'trim-tip'
    tracks.append(tip)
  }
  tip.textContent = text
  const half = tip.offsetWidth / 2
  tip.style.left =
    timelineScroll.scrollLeft +
    clamp(x - timelineScroll.scrollLeft, half, timelineScroll.clientWidth - half - 8) +
    'px'
}
tracks.onpointerdown = (e) => {
  if (!duration() || e.button !== 0 || drag || e.target.closest('button,[data-action]')) return
  pause()
  // Committing an inspector field can rebuild the timeline before capture.
  if (document.activeElement.matches('#options input, #options select')) document.activeElement.blur()
  const scene = e.target.closest('.scene')
  const item = scene && lanes.querySelector('.scene[data-index="' + scene.dataset.index + '"]')
  if (scene && !item) return
  const edge = e.target.dataset.edge
  const time = timelineTime(e.clientX)
  if (item) {
    const index = +item.dataset.index
    if (index !== p.selected) {
      p.selected = index
      highlight()
      inspector()
      buttons()
    }
    item.focus({ preventScroll: true })
  }
  const c = chosen()
  const scrub = !item || (!isAudio() && e.target.tagName === 'CANVAS')
  drag = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    time,
    item,
    edge,
    c,
    from: p.selected,
    before: { ...c },
    playhead: p.time,
    scrub,
  }
  ;(item || tracks).setPointerCapture(e.pointerId)
  if (edge) seek(c.at + (edge === 'end' ? Math.max(0, length(c) - 0.001) : 0), false)
  else seek(time, !item)
}
tracks.onpointermove = (e) => {
  if (!drag || drag.id !== e.pointerId) return
  moveDrag(e.clientX, e.clientY)
  cancelAnimationFrame(drag.pan)
  const bounds = timelineScroll.getBoundingClientRect()
  const left = e.clientX - bounds.left
  const right = bounds.right - e.clientX
  if (Math.min(left, right) > 24 || !(drag.moving || drag.scrub)) return
  // A finger dragging the ruler, waveform or trim handle can reach offscreen
  // material even when the zoomed timeline has no visible scrollbar.
  const delta = clamp((left < right ? left - 24 : 24 - right) / 3, -14, 14)
  function pan() {
    if (!drag) return
    const last = timelineScroll.scrollLeft
    const limit = Math.max(0, tracks.offsetWidth + 8 - timelineScroll.clientWidth)
    timelineScroll.scrollLeft = clamp(last + delta, 0, limit)
    if (timelineScroll.scrollLeft === last) return
    moveDrag(e.clientX, e.clientY)
    drag.pan = requestAnimationFrame(pan)
  }
  drag.pan = requestAnimationFrame(pan)
}
function moveDrag(clientX, clientY) {
  const { item, edge, c, before, x } = drag
  const pos = timelineTime(clientX)
  if (drag.scrub) return seek(pos)
  if (Math.abs(clientX - x) < 3 && (!isAudio() || Math.abs(clientY - drag.y) < 5) && !drag.moving) return
  if (!drag.moving) {
    drag.moving = true
    item.classList.add(edge ? 'trimming' : 'moving')
  }
  const change = pos - drag.time
  if (edge) {
    const minStart = isAudio() ? Math.max(0, before.start - before.at * c.speed) : 0
    const minLength = Math.min(0.05, length(before)) * c.speed
    c[edge] =
      edge === 'start'
        ? clamp(before.start + change * c.speed, minStart, c.end - minLength)
        : clamp(before.end + change * c.speed, c.start + minLength, c.asset.duration)
    const left = before.at + (c.start - before.start) / c.speed
    const right = before.at + (c.end - before.start) / c.speed
    if (isAudio()) c.at = left
    item.style.left = left * pxPerSecond + 'px'
    item.style.width = length(c) * pxPerSecond + 'px'
    drawSource(item, c, item.dataset.ink)
    const input = $('#' + edge)
    if (input) input.value = round(c[edge])
    drag.trimTime = edge === 'start' ? left : right
    trimTip(
      (edge === 'start' ? 'In ' : 'Out ') + c[edge].toFixed(3) + 's · ' + length(c).toFixed(3) + 's',
      drag.trimTime * pxPerSecond,
    )
    seek(c.at + (edge === 'end' ? length(c) - 0.001 : 0), false)
  } else if (isAudio()) {
    const lane = clamp(audioRowAt(clientY), 0, p.audioTracks.length - 1)
    const delta = Math.abs(clientX - x) < 4 ? 0 : change
    Object.assign(c, audioPosition(c, { lane, time: clamp(before.at + delta, 0, 36000) }))
    item.style.left = c.at * pxPerSecond + 'px'
    item.style.top = videoHeight() + Math.min(c.lane, p.audioTracks.length - 1) * rowHeight + 'px'
    item.style.zIndex = 4
    if ($('#at')) $('#at').value = round(c.at)
    const label = p.audioTracks[c.lane] ? nameFor(p.audioTracks[c.lane], c.lane) : 'New track'
    trimTip(label + ' · ' + c.at.toFixed(3) + 's', c.at * pxPerSecond)
  } else {
    item.style.transform = 'translateX(' + change * pxPerSecond + 'px)'
    drag.to = p.clips.indexOf(findAt(clamp(pos, 0, duration())))
    for (const a of all('.scene')) a.classList.toggle('target', +a.dataset.index === drag.to && a !== item)
  }
}
function finishDrag(cancel) {
  const { c, from, to, moving, before, edge, playhead, pan } = drag
  cancelAnimationFrame(pan)
  drag = null
  $('.trim-tip')?.remove()
  if (!moving) {
    if (cancel) seek(playhead)
    else if (edge) sync()
    return
  }
  const after = { ...c }
  Object.assign(c, before)
  p.time = playhead
  if (
    cancel ||
    to === from ||
    (to == null &&
      after.start === before.start &&
      after.end === before.end &&
      after.at === before.at &&
      after.lane === before.lane)
  ) {
    render()
    return
  }
  remember()
  if (to != null) return reorder(from, to)
  Object.assign(c, after)
  focus(from, edge === 'end' ? Math.max(0, length(c) - 0.001) : 0)
}
window.addEventListener('lostpointercapture', (e) => {
  if (drag?.id === e.pointerId) finishDrag(e.target === document)
})
tracks.onpointercancel = (e) => {
  if (drag?.id === e.pointerId) finishDrag(true)
}
window.addEventListener(
  'keydown',
  (e) => {
    if (drag && !['Shift', 'Control', 'Meta', 'Alt'].includes(e.key)) {
      finishDrag(true)
      if (e.key === 'Escape') e.preventDefault()
    }
  },
  true,
)
canvas.onpointerdown = (e) => {
  if (!chosen() || e.button !== 0) return
  const box = canvas.getBoundingClientRect(),
    c = chosen()
  if (waveView()) {
    pause()
    seek(
      c.at +
        clamp((((e.clientX - box.left) / box.width) * c.asset.duration - c.start) / c.speed, 0, length(c)),
    )
    return
  }
  if (track(c)) {
    if (playing) return pause()
    const video = findAt(p.time)
    if (!video) return
    p.selected = p.clips.indexOf(video)
    inspector()
    highlight()
    buttons()
    return canvas.onpointerdown(e)
  }
  const { x, y } = c
  let moved = false
  const screen = $('.screen')
  canvas.setPointerCapture(e.pointerId)
  canvas.onpointermove = (ev) => {
    const dx = ev.clientX - e.clientX,
      dy = ev.clientY - e.clientY
    if (!moved && Math.hypot(dx, dy) < 4) return
    if (!moved) remember()
    moved = true
    const snap = (v) => (Math.abs(v) < 1 && !ev.altKey ? 0 : clamp(v, -300, 300))
    c.x = snap(x + (100 * dx) / box.width)
    c.y = snap(y + (100 * dy) / box.height)
    const [w, h] = projectSize()
    if ($('#x')) {
      $('#x').value = round((c.x * w) / 100)
      $('#y').value = round((c.y * h) / 100)
    }
    screen.classList.toggle('guide-x', c.x === 0)
    screen.classList.toggle('guide-y', c.y === 0)
    paint()
  }
  canvas.onpointercancel = () => {
    moved = true
  }
  canvas.onlostpointercapture = () => {
    if (moved) library.changed()
    screen.classList.remove('guide-x', 'guide-y')
    canvas.onpointermove = null
    if (!moved) toggle()
  }
}
function render() {
  layout()
  const wave = waveView()
  $('.studio').classList.toggle('audio', wave)
  $('#projects span').textContent = p.name
  $('#projects').title = p.name + ' · Projects'
  $('.save-state').textContent = p.status || ''
  $('#empty').hidden = !!chosen()
  const loading = !chosen() && p.demo && !p.unavailable && !p.assets.length
  $('.screen').classList.toggle('loading', loading)
  $('.hint').hidden = !p.demo
  $('#empty').textContent = loading ? 'Loading demo…' : 'Import video or audio'
  canvas.hidden = !chosen()
  picker.accept = 'video/*,audio/*,.mkv,.mov,.m4a,.flac,.opus'
  $('#snapshot').hidden = wave
  $('.project-size').hidden = !hasVideo() || wave
  $('#collapse').hidden = !hasVideo()
  $('#collapse').innerHTML =
    icon(wave ? 'PanelTopOpen' : 'PanelTopClose') +
    '<span>' +
    (wave ? 'Show video' : 'Hide video') +
    '</span>'
  $('#collapse').title = wave ? 'Show video' : 'Hide video and edit waveforms'
  $('#collapse').setAttribute('aria-label', wave ? 'Show video' : 'Hide video')
  $('#collapse').setAttribute('aria-pressed', wave)
  const ratioMenu = $('#ratio')
  ratioMenu.replaceChildren(
    ...[...Object.keys(presetRatios), 'Original', 'custom'].map(
      (k) => new Option(k === 'custom' ? (p.ratio === 'custom' ? p.custom.join(' × ') : 'Custom…') : k, k),
    ),
  )
  ratioMenu.value = p.ratio
  ratioMenu.title = 'Canvas · ' + projectSize().join(' × ')
  const [w, h] = wave ? [1280, 720] : dimensions(1280)
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  canvas.style.aspectRatio = canvas.width + '/' + canvas.height
  canvas.style.setProperty('--preview-ratio', canvas.width / canvas.height)
  canvas.title = wave ? 'Click to seek' : 'Click to play. Drag to position the clip.'
  $('#zoom').value = p.zoom
  rangeFill($('#zoom'))
  showAssets()
  inspector()
  buttons()
  timeline()
  seek(p.time, false)
  drawIcons()
}
// Keep one editor instance when switching views. The fragment can also be
// bookmarked without including file names, media or edit data in the URL.
const expandButton = $('#expand')
const expanded = () => document.documentElement.classList.contains('editor-view')
let pagePosition = 0
function reflectView() {
  const wide = location.hash === '#editor'
  if (wide && !expanded()) pagePosition = window.scrollY
  document.documentElement.classList.toggle('editor-view', wide)
  if (!expandButton) return
  if (wide) $('#help').before($('#theme'))
  else $('header nav').append($('#theme'))
  const label = wide ? 'Exit editor view' : 'Expand editor'
  expandButton.setAttribute('aria-pressed', wide)
  expandButton.title = label + (wide ? ' (Esc)' : ' (F)')
  expandButton.setAttribute('aria-label', label)
  expandButton.innerHTML = icon(wide ? 'Shrink' : 'Expand') + '<span>' + label + '</span>'
  drawIcons()
}
function switchView() {
  const wide = !expanded()
  history.replaceState(null, '', wide ? '#editor' : location.pathname + location.search)
  reflectView()
  window.scrollTo({ top: wide ? 0 : pagePosition, behavior: 'instant' })
}
expandButton?.addEventListener('click', switchView)
window.addEventListener('hashchange', reflectView)
reflectView()
new ResizeObserver(() => {
  if (!drag) timeline()
}).observe($('.scroll'))
window.addEventListener('keydown', (e) => {
  if ($('dialog[open]') || drag || e.defaultPrevented) return
  if (e.key === 'Escape') {
    if ($('.clip-menu')) return closeMenu()
    if (expanded() && !document.fullscreenElement) switchView()
    return
  }
  if (e.target.closest('input:not([type=range]),select,textarea,[contenteditable]')) {
    if (e.key === 'Enter') e.target.blur()
    return
  }
  if (e.target.closest('a,header,#docs,footer') || e.altKey) return
  const key = e.key.toLowerCase()
  if (e.ctrlKey || e.metaKey) {
    if (key === 'z') $(e.shiftKey ? '#redo' : '#undo').click()
    else if (key === 'y') $('#redo').click()
    else if (key === 'd' && chosen()) $('#duplicate').click()
    else return
  } else if (key === 'f' && !document.fullscreenElement) {
    if (!e.repeat) switchView()
  } else if (key === '?') $('#help').click()
  else if (!chosen()) return
  else if (key === 'delete' || key === 'backspace') $('#delete').click()
  else if (e.target.matches('input[type=range]')) return
  else if (key === 's') $('#split').click()
  else if (key === 'i' || key === 'o') trimHere(key === 'i' ? 'start' : 'end')
  else if (key === ' ') toggle()
  else if (key === 'home' || key === 'end') {
    pause()
    seek(key === 'home' ? 0 : duration())
  } else if (['arrowleft', 'arrowright'].includes(key))
    step((key === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 30 : 1))
  else return
  e.preventDefault()
  closeMenu()
})
function step(frames) {
  pause()
  seek(p.time + frames / 30)
}
$('#step-back').onclick = () => step(-1)
$('#step-forward').onclick = () => step(1)
$('time').onclick = () => {
  if (!chosen()) return
  pause()
  openModal('Go to time', number('Timeline position (s)', 'position', p.time, duration()), 'Go', () => {
    const t = $('#position').valueAsNumber
    if (!Number.isFinite(t) || t < 0 || t > duration() + 0.0005)
      throw Error('Enter a time within the timeline.')
    modal.close()
    seek(t)
  })
  $('#position').select()
}
$('time').onkeydown = (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    $('time').click()
  }
}
$('#help').onclick = () => {
  pause()
  const shortcuts = [
    ['Expand or restore editor', 'F'],
    ['Play or pause', 'Space'],
    ['Step 1/30 second', '← / →'],
    ['Step one second', 'Shift + ← / →'],
    ['Start or end', 'Home / End'],
    ['Split', 'S'],
    ['Trim in or out at playhead', 'I / O'],
    ['Duplicate', '⌘ / Ctrl + D'],
    ['Delete clip', 'Delete / ⌫'],
    ['Undo', '⌘ / Ctrl + Z'],
    ['Redo', '⇧ + ⌘ / Ctrl + Z'],
  ]
  const tips = isAudio()
    ? 'Drag clips across tracks or trim either edge. Click a track name for volume and pan. M mutes a track and S solos it.'
    : 'Drag a filmstrip to reorder clips. Scrub along the waveform and drag either edge to trim. Use the button between clips to crossfade.'
  openModal(
    'Editing shortcuts',
    '<p>' +
      tips +
      '</p><div class="shortcuts">' +
      shortcuts.map(([a, b]) => '<div>' + a + '<kbd>' + b + '</kbd></div>').join('') +
      '</div>',
    'Done',
    () => modal.close(),
  )
}

let link,
  generation = 0
const primary = $('button.primary'),
  status = $('#status')
function stopExport() {
  generation++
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
    if ($('.fields').inert) {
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
  primary.hidden = true
  status.textContent = 'Ready · ' + (blob.size / 1e6).toFixed(2) + ' MB'
  link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'silk-frame.' + ext
  link.className = 'primary'
  link.innerHTML = icon('Download') + 'Download ' + ext.toUpperCase()
  primary.after(link)
  drawIcons()
}
modal.onclose = stopExport
$('#close').onclick = () => modal.close()
const library = workspace({
  fresh,
  current: () => p,
  show: changeProject,
  prepare,
  release: releaseAsset,
  notice,
  blocked: () => {
    if (busy || recorder) {
      notice('Finish importing or recording first.')
      return true
    }
    pause()
    return false
  },
})
$('#export').onclick = () => {
  if (busy || recorder) return notice('Finish importing or recording before export.')
  pause()
  exportDialog({
    previewVideos,
    project: p,
    videos: videos(),
    audio: audioClips(),
    duration: duration(),
    videoDuration: videoEnd(),
    size: projectSize(),
    changed: library.changed,
    select,
    number,
    icon,
    drawIcons,
  })
}
render()
busy = true
library.start().then((opened) => {
  busy = false
  if (!opened) loadDemo()
})
