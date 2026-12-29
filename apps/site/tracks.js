import { clipDuration } from './timing.js'

export const isSound = (c) => !!c && (!c.asset.video || c.audioOnly === true)
export const newTrack = () => ({ name: '', volume: 100, pan: 0, muted: false, solo: false })
export const busFor = (p, c) => (isSound(c) ? p.audioTracks[c.lane] : p.videoTrack)
export const nameFor = (bus, index) => bus.name || (index < 0 ? 'Video' : 'Audio ' + (index + 1))
export const buses = (p) => [...(p.clips.some((c) => !isSound(c)) ? [p.videoTrack] : []), ...p.audioTracks]
export const silenced = (bus, solo) => bus.muted || (solo && !bus.solo)

export function freeLane(p, clip, index, at = clip.at) {
  const end = at + clipDuration(clip)
  return !p.clips.some(
    (c) =>
      c !== clip && isSound(c) && c.lane === index && c.at < end - 1e-6 && at < c.at + clipDuration(c) - 1e-6,
  )
}
export function availableLane(p, clip, index, at = clip.at) {
  if (index >= 0 && index < p.audioTracks.length && freeLane(p, clip, index, at)) return index
  const empty = p.audioTracks.findIndex(
    (_, i) => !p.clips.some((c) => isSound(c) && c !== clip && c.lane === i),
  )
  return empty === -1 ? p.audioTracks.length : empty
}
// Older projects had one row per audio clip. A longer trim or a slower
// playback speed can also require another row to keep both clips accessible.
export function layoutAudio(p) {
  const selected = p.clips[p.selected]
  const clips = p.clips.filter(isSound)
  // Resolve a collision on the edited clip before visiting its neighbors.
  if (isSound(selected) && selected.lane !== undefined) {
    clips.splice(clips.indexOf(selected), 1)
    clips.unshift(selected)
  }
  for (const c of clips) {
    const index = availableLane(p, c, c.lane)
    if (index === p.audioTracks.length) p.audioTracks.push(newTrack())
    c.lane = index
  }
}

export function mixerRow({ bus, index, height, edit, toggle, volume, icon }) {
  const row = document.createElement('div')
  row.className = 'mixer-row'
  row.dataset.lane = index
  row.style.height = height + 'px'
  const name = nameFor(bus, index)
  row.innerHTML =
    '<button class="track-settings"><b></b>' +
    icon('Settings2') +
    '</button>' +
    '<button class="track-mute">M</button><button class="track-solo">S</button>' +
    '<input type="range" class="track-fader" min="0" max="200">'
  const [settings, mute, solo] = row.querySelectorAll('button')
  settings.querySelector('b').textContent = name
  for (const [button, label, action] of [
    [settings, 'Track settings for ', edit],
    [mute, 'Mute ', () => toggle('muted')],
    [solo, 'Solo ', () => toggle('solo')],
  ]) {
    button.title = label + name
    button.setAttribute('aria-label', button.title)
    button.onclick = action
  }
  const slider = row.querySelector('input')
  slider.setAttribute('aria-label', name + ' volume')
  let adjusting = false
  slider.oninput = () => {
    volume(slider.valueAsNumber, !adjusting)
    adjusting = true
  }
  slider.onchange = slider.onblur = () => {
    adjusting = false
  }
  return row
}

export function updateMixer(row, bus, solo) {
  row.querySelector('.track-mute').setAttribute('aria-pressed', bus.muted)
  row.querySelector('.track-solo').setAttribute('aria-pressed', bus.solo)
  row.classList.toggle('silenced', silenced(bus, solo))
  const slider = row.querySelector('input')
  slider.value = bus.volume
  slider.title = 'Volume · ' + bus.volume + '%'
  slider.setAttribute('aria-valuetext', bus.volume + '%')
  slider.style.setProperty('--fill', bus.volume / 2 + '%')
}
