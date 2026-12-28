// The page around the player of the package.
import { Player } from '../npm/player.js'

const $ = (id) => document.getElementById(id)
const stage = $('stage'), player = new Player($('screen'))
let source = null, title = '', isSliding = false, quiet = 0

const clock = (s) => {
  const n = Math.floor(s), two = (k) => String(k).padStart(2, '0'), hours = Math.floor(n / 3600)
  return hours ? `${hours}:${two(Math.floor(n / 60) % 60)}:${two(n % 60)}` : `${Math.floor(n / 60)}:${two(n % 60)}`
}
const icon = (button, name, label) => { $(button).querySelector('use').setAttribute('href', `#${name}`); $(button).setAttribute('aria-label', label); $(button).title = label }
const fill = (slider) => slider.style.setProperty('--part', `${(slider.value - slider.min) / (slider.max - slider.min || 1) * 100}%`)

// What is shown -----------------------------------------------------------------------------------------------------------------------
const NAMES = { h264: 'H.264', aac: 'AAC', hevc: 'HEVC', vp9: 'VP9', av1: 'AV1' }, WHO = { webcodecs: "the browser's decoder", own: 'our own decoder' }
const showLine = () => {
  const m = player.media
  if (!m) return
  const parts = []
  if (m.picture) {
    const { codec, width, height, decoder, reason } = m.picture
    parts.push(`${NAMES[codec] ?? codec} ${width}×${height} with ${WHO[decoder]}${reason ? ', because the browser gave up' : ''}, drawn with ${player.renderer}`)
  }
  if (m.sound) parts.push(`${NAMES[m.sound.codec] ?? m.sound.codec} ${m.sound.sampleRate / 1000} kHz, ${['', 'mono', 'stereo'][m.sound.channels] ?? `${m.sound.channels} channels`}, with ${WHO[m.sound.decoder]}`)
  for (const [kind, e] of Object.entries(m.problems)) parts.push(`${kind === 'picture' ? 'No picture' : 'No sound'}: ${e.message}`)
  if (player.late > 5) parts.push(`${player.late} pictures came too late`)
  $('line').textContent = parts.join('. ') + '.'
}
const showTime = () => {
  const { currentTime, duration } = player
  if (!isSliding) { $('seek').value = currentTime; fill($('seek')) }
  $('now').textContent = clock(isSliding ? Number($('seek').value) : currentTime)
  $('end').textContent = clock(duration)
  $('seek').setAttribute('aria-valuetext', `${$('now').textContent} of ${$('end').textContent}`)
}
const showState = () => {
  const { state } = player, isOpen = player.media !== null, isPlaying = !player.paused
  stage.dataset.state = state === 'failed' && !isOpen ? 'empty' : state
  stage.classList.toggle('no-picture', isOpen && !player.media.picture)
  $('sound-only').hidden = !isOpen || player.media.picture !== null || state === 'failed'
  if (isOpen && !player.media.picture) $('sound-only').textContent = player.media.problems.picture ? `Only sound: ${player.media.problems.picture.message}.` : 'Only sound'
  $('empty').hidden = state === 'failed'
  $('bar').hidden = !isOpen
  // Not at once, for a moment of waiting is no news.
  clearTimeout(quiet)
  if (['loading', 'waiting', 'seeking'].includes(state)) quiet = setTimeout(() => { $('busy').hidden = false }, 250); else $('busy').hidden = true
  $('error').hidden = state !== 'failed'
  if (state === 'failed') $('error').textContent = explain(player.error)
  icon('toggle', state === 'ended' ? 'again' : isPlaying ? 'pause' : 'play', state === 'ended' ? 'Play again' : isPlaying ? 'Pause' : 'Play')
  document.title = isOpen && title ? `${title} – Play an MP4` : 'Play an MP4'
  $('about').hidden = !isOpen
  showLine(); showTime(); wake()
}
const showVolume = () => {
  const isOff = player.muted || player.volume === 0
  $('volume').value = player.muted ? 0 : player.volume
  fill($('volume'))
  icon('mute', isOff ? 'quiet' : 'loud', isOff ? 'Sound on' : 'Sound off')
}
const explain = (e) => ({
  format: 'This is not a file that can be played here. It takes MP4, M4A and MOV files.',
  unsupported: `This file cannot be played here: ${e.message}.`,
  source: `The file cannot be read: ${e.message}.`,
  memory: 'The file needs more memory than the browser gives.',
})[e.code] ?? `The player stopped: ${e.message}.`

// Files ------------------------------------------------------------------------------------------------------------------------------
const open = async (from, name) => {
  source = from; title = name
  $('name').textContent = name
  // Before anything is waited for, so that the browser still sees the click.
  try {
    await player.open(from, { decoder: $('decoder').value })
    $('seek').max = player.duration || 1
    showState()
    await player.play()
  } catch { /* the player says it in its state */ }
}
const openFile = (f) => { if (f) { open(f, f.name); stage.focus({ preventScroll: true }) } }
const openAddress = (url) => {
  let name = url
  try { name = decodeURIComponent(new URL(url, location).pathname.split('/').pop()) || url } catch { /* the address as it is */ }
  open(url, name)
}
$('choose').onclick = () => $('file').click()
$('file').onchange = (e) => { openFile(e.target.files[0]); e.target.value = '' }
$('address').onsubmit = (e) => { e.preventDefault(); if ($('url').value) openAddress($('url').value) }
$('decoder').onchange = async () => {
  if (!source) return
  const at = player.currentTime, isPlaying = !player.paused
  try {
    await player.open(source, { decoder: $('decoder').value })
    await player.seek(at)
    if (isPlaying) await player.play()
  } catch { /* the player says it in its state */ }
}
addEventListener('dragover', (e) => { e.preventDefault(); stage.classList.add('over') })
addEventListener('dragleave', (e) => { if (!e.relatedTarget) stage.classList.remove('over') })
addEventListener('drop', (e) => {
  e.preventDefault()
  stage.classList.remove('over')
  const url = e.dataTransfer.getData('text/uri-list')
  if (e.dataTransfer.files.length) openFile(e.dataTransfer.files[0]); else if (url) openAddress(url)
})

// Controls ---------------------------------------------------------------------------------------------------------------------------
const toggle = () => { if (!player.media) return; if (player.paused) player.play().catch(() => {}); else player.pause() }
const seek = (s) => player.seek(s).catch(() => {})
const isFull = () => document.fullscreenElement === stage || stage.classList.contains('fill')
const full = async () => {
  if (document.fullscreenElement) return document.exitFullscreen()
  // Phones that only make videos of their own large get the whole window.
  try { if (!stage.requestFullscreen) throw null; await stage.requestFullscreen() } catch { stage.classList.toggle('fill') }
  showFull()
}
const showFull = () => icon('full', isFull() ? 'small' : 'large', isFull() ? 'Leave full screen' : 'Full screen')
$('toggle').onclick = toggle
$('screen').onclick = () => { if (matchMedia('(pointer: coarse)').matches && stage.classList.contains('idle')) return wake(); toggle() }
$('screen').ondblclick = full
$('seek').oninput = () => { isSliding = true; fill($('seek')); showTime(); seek(Number($('seek').value)) }
$('seek').onchange = () => { isSliding = false; showTime() }
$('volume').oninput = () => { player.muted = false; player.volume = $('volume').value }
$('mute').onclick = () => { if (player.volume === 0) player.volume = 0.5; else player.muted = !player.muted }
$('full').onclick = full
document.addEventListener('fullscreenchange', showFull)

const KEYS = {
  ' ': toggle, k: toggle, f: full, m: () => $('mute').click(), Home: () => seek(0), End: () => seek(player.duration),
  ArrowLeft: () => seek(player.currentTime - 5), ArrowRight: () => seek(player.currentTime + 5), j: () => seek(player.currentTime - 10), l: () => seek(player.currentTime + 10),
  ArrowUp: () => { player.muted = false; player.volume += 0.1 }, ArrowDown: () => { player.volume -= 0.1 },
  Escape: () => { stage.classList.remove('fill'); showFull() },
}
addEventListener('keydown', (e) => {
  const at = e.target
  if (e.ctrlKey || e.metaKey || e.altKey || !player.media || at.matches('input[type="url"], select')) return
  // A button that has the focus keeps its own key, and a slider moves with the arrows by what the page does with them.
  if (at.matches('button') && (e.key === ' ' || e.key === 'Enter')) return
  const digit = /^[0-9]$/.test(e.key) ? () => seek(player.duration * Number(e.key) / 10) : null, act = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key] ?? digit
  if (!act) return
  e.preventDefault()
  act()
  wake()
})

// The controls go away while a picture plays and nobody moves.
let idle = 0
const wake = () => {
  stage.classList.remove('idle')
  clearTimeout(idle)
  idle = setTimeout(() => { if (player.state === 'playing' && player.media?.picture && !isSliding) stage.classList.add('idle') }, 2500)
}
for (const n of ['pointermove', 'pointerdown', 'focusin']) stage.addEventListener(n, wake)

for (const n of ['state', 'open', 'decoder']) player.addEventListener(n, showState)
player.addEventListener('time', () => { showTime(); if (player.late > 5) showLine() })
player.addEventListener('volume', showVolume)
showVolume(); showState()
const asked = new URLSearchParams(location.search).get('src')
if (asked) { $('url').value = asked; openAddress(asked) }
