import { downloadZip } from 'client-zip'
import { context, mix } from './media.js'
import { prepareSound } from './tempo.js'
import { layersAt, composite } from './transitions.js'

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
const audioFormats = { wav: 'WAV · PCM', m4a: 'M4A · AAC', ogg: 'Ogg · Opus', flac: 'FLAC · Lossless' }
export const isAudioFormat = (format) => Object.hasOwn(audioFormats, format)
const formats = {
  mp4: 'MP4 · H.264',
  webm: 'WebM · VP9',
  mov: 'MOV · H.264',
  mkv: 'MKV · VP9',
  gif: 'GIF',
  ...audioFormats,
}
const sizes = {
  vertical: [1080, 1920],
  square: [1080, 1080],
  portrait: [1080, 1350],
  wide: [1920, 1080],
  hd: [1280, 720],
}
const rates = ['23.976', '24', '25', '29.97', '30', '48', '50', '59.94', '60', '120']
const even = (n) => Math.max(2, Math.round(n / 2) * 2)
const clean = (name) =>
  name
    .trim()
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/^\.+/, '')
    .slice(0, 80) || 'Export'
const pairs = (list) => list.map((item) => [item, item + ' fps'])
function dimensions(o, size) {
  if (o.resolution === 'custom') return [o.width, o.height]
  if (sizes[o.resolution]) return sizes[o.resolution]
  const edge = { medium: 1280, small: 854, tiny: 640, preview: 480 }[o.resolution]
  return edge ? size.map((n) => even((n * edge) / Math.max(...size))) : size
}
function frame(clip, o) {
  return o.framing === 'project' ? clip : { ...clip, fit: o.framing }
}
function output(name, format, size) {
  return {
    name,
    format,
    resolution: 'source',
    framing: 'project',
    width: size[0],
    height: size[1],
    lock: true,
    fps: '30',
    gifRate: '10',
    colors: '128',
    mode: 'quality',
    quality: 75,
    bitrate: 5000,
    rateControl: 'variable',
    keyframes: 2,
    include: true,
    audioRate: '160',
  }
}
function encode(job, signal, progress) {
  const worker = new Worker('/process.js', { type: 'module' })
  let cancel
  return new Promise((resolve, reject) => {
    cancel = () => reject(signal.reason)
    signal.addEventListener('abort', cancel, { once: true })
    worker.onerror = () => reject(Error('Could not start the encoder. Reload and try again.'))
    worker.onmessage = ({ data }) => {
      if (data.error) reject(Error(data.error))
      else if (data.blob) resolve(data.blob)
      else progress(data.status)
    }
    worker.postMessage(job, job.samples?.map((a) => a.buffer) || [])
  }).finally(() => {
    signal.removeEventListener('abort', cancel)
    worker.terminate()
  })
}

export function exportDialog({
  previewVideos,
  project,
  videos,
  audio,
  duration,
  videoDuration,
  size,
  changed,
  select,
  number,
  icon,
  drawIcons,
}) {
  const hasVideo = videos.length > 0
  const outputs = project.outputs
  const available = hasVideo ? formats : audioFormats
  if (!outputs.length) outputs.push(output(project.name, hasVideo ? 'mp4' : 'wav', size))
  let index = Math.min(project.outputIndex || 0, outputs.length - 1)
  const dialog = document.createElement('dialog')
  dialog.id = 'exports'
  dialog.setAttribute('aria-labelledby', 'exports-title')
  dialog.innerHTML = `<div class="heading"><h2 id="exports-title">Export</h2>
 <button id="exit-exports" aria-label="Close exports">${icon('X')}</button></div>
 <div class="export-body">
 <aside><div class="out-label">Outputs <small id="out-count"></small></div>
 <div class="output-list"></div>
 <button class="soft" id="add-output">${icon('Plus')}Add output</button>
 <div class="templates" hidden></div>
 <div class="frame-wrap"><canvas id="frame-proof"></canvas><small>Framing at playhead</small></div>
 </aside>
 <div class="out-fields"></div></div>
 <div class="export-foot"><div id="export-info" role="status"></div>
 <button class="soft" id="batch">Export all</button>
 <button class="primary" id="single">Export selected</button></div>`
  document.body.append(dialog)
  const $ = (sel) => dialog.querySelector(sel)
  const single = $('#single'),
    all = $('#batch'),
    info = $('#export-info'),
    body = $('.export-body')
  const fields = $('.out-fields'),
    list = $('.output-list')
  let controller, link
  // A waveform-only view leaves video elements at the last displayed frame.
  // Seek each active layer once, including both sides of a same-source dissolve.
  const layers = layersAt(videos, Math.min(project.time, videoDuration))
  const images = previewVideos(layers)
  function proof() {
    const o = outputs[index]
    const [width, height] = dimensions(o, size)
    if ($('.frame-wrap').hidden || !(width > 0 && height > 0)) return
    const target = $('#frame-proof')
    const factor = Math.min(440 / width, 260 / height)
    target.width = Math.max(1, Math.round(width * factor))
    target.height = Math.max(1, Math.round(height * factor))
    const framed = layers.map((l) => ({ ...l, clip: frame(l.clip, o), image: images.get(l.clip) }))
    composite(target.getContext('2d'), framed, (clip) => {
      const video = framed.find((l) => l.clip === clip).image
      return video?.readyState >= 2 && !video.seeking ? video : null
    })
  }
  for (const { clip, time } of layers) {
    const video = images.get(clip)
    video.addEventListener('seeked', proof)
    if (Math.abs(video.currentTime - time) > 0.0005) video.currentTime = time
  }
  function clearLink() {
    if (link) {
      URL.revokeObjectURL(link.href)
      link.remove()
      link = null
    }
    single.hidden = false
  }
  function updateInfo() {
    const o = outputs[index],
      sound = audioFormats[o.format],
      seconds = sound ? duration : videoDuration
    const audioRate =
      o.include && audio.some((c) => !c.muted && c.asset.buffer && c.volume) ? +o.audioRate : 0
    const kbps = sound
      ? o.format === 'wav'
        ? 1536
        : o.format === 'flac'
          ? 0
          : +o.audioRate
      : o.mode === 'bitrate' && o.format !== 'gif'
        ? o.bitrate + audioRate
        : 0
    info.textContent =
      +seconds.toFixed(3) +
      ' s' +
      (kbps ? ' · About ' + ((kbps * seconds) / 8000).toFixed(2) + ' MB' : '') +
      (hasVideo && duration > videoDuration + 0.005 && !sound ? ' · Ends with video' : '')
  }
  function refresh() {
    clearLink()
    const o = outputs[index]
    list.replaceChildren()
    $('#out-count').textContent = outputs.length
    outputs.forEach((item, i) => {
      const btn = document.createElement('button')
      btn.className = 'out-row'
      btn.setAttribute('aria-pressed', i === index)
      btn.innerHTML =
        icon(audioFormats[item.format] ? 'AudioLines' : item.format === 'gif' ? 'Image' : 'Film') +
        '<span><b></b><small></small></span>'
      btn.querySelector('b').textContent = item.name || 'Untitled'
      btn.querySelector('small').textContent =
        item.format.toUpperCase() +
        ' · ' +
        (audioFormats[item.format] ? 'Audio' : dimensions(item, size).join(' × '))
      btn.onclick = () => {
        index = i
        draw()
        changed()
        list.children[i].focus({ preventScroll: true })
      }
      list.append(btn)
    })
    $('.frame-wrap').hidden = !!audioFormats[o.format] || !hasVideo
    proof()
    const row = list.children[index]
    if (row && dialog.open) {
      const area = list.getBoundingClientRect(),
        rect = row.getBoundingClientRect()
      if (rect.right > area.right) list.scrollLeft += rect.right - area.right
      else if (rect.left < area.left) list.scrollLeft += rect.left - area.left
      if (rect.bottom > area.bottom) list.scrollTop += rect.bottom - area.bottom
      else if (rect.top < area.top) list.scrollTop += rect.top - area.top
    }
    all.hidden = outputs.length < 2
    all.textContent = 'Export all (' + outputs.length + ')'
    single.textContent = outputs.length === 1 ? 'Export ' + o.format.toUpperCase() : 'Export selected'
    updateInfo()
    drawIcons()
  }
  function add(item) {
    outputs.push(item)
    index = outputs.length - 1
    changed()
    draw()
    $('#output-name').focus()
    $('#output-name').select()
  }
  const templates = $('.templates')
  const presets = hasVideo
    ? [
        ['Reels & Stories', 'vertical', 'mp4'],
        ['Square post', 'square', 'mp4'],
        ['Portrait post', 'portrait', 'mp4'],
        ['Landscape', 'wide', 'mp4'],
        ['Animated GIF', 'preview', 'gif'],
        ['Audio mix', 'source', 'm4a'],
      ]
    : [
        ['Lossless', 'source', 'flac'],
        ['Podcast', 'source', 'm4a'],
        ['Waveform audio', 'source', 'wav'],
        ['Opus', 'source', 'ogg'],
      ]
  for (const [name, resolution, format] of presets) {
    const b = document.createElement('button')
    b.innerHTML = '<b></b><small></small>'
    b.firstChild.textContent = name
    b.lastChild.textContent = audioFormats[format]
      ? audioFormats[format]
      : sizes[resolution]?.join(' × ') || '480 px'
    b.onclick = () =>
      add({ ...output(name, format, size), resolution, framing: sizes[resolution] ? 'fill' : 'project' })
    templates.append(b)
  }
  $('#add-output').onclick = () => {
    templates.hidden = !templates.hidden
    $('#add-output').setAttribute('aria-expanded', !templates.hidden)
  }
  function draw() {
    templates.hidden = true
    $('#add-output').setAttribute('aria-expanded', 'false')
    project.outputIndex = index
    const o = outputs[index]
    const priorFocus = fields.contains(document.activeElement) && document.activeElement.id
    const sound = !!audioFormats[o.format],
      gif = o.format === 'gif'
    const audio = sound || (!gif && o.include)
    const input = (label, id, min, max) =>
      number(label, id, o[id], max).replace('min="0"', `min="${min}" required`)
    const menu = (label, id, items) => select(label, id, items, String(o[id]))
    const check = (label, id) =>
      `<label class="check"><input type="checkbox" id="${id}" ${o[id] ? 'checked' : ''}>${label}</label>`
    let html = `<div class="out-name"><label>Output name<input type="text" id="output-name" maxlength="70"></label>
   <button id="copy-output" aria-label="Duplicate output" title="Duplicate output">${icon('CopyPlus')}</button>
   <button id="remove-output" aria-label="Remove output" title="Remove output" ${outputs.length === 1 ? 'disabled' : ''}>${icon('Trash2')}</button></div>`
    html += menu('Format', 'format', available)
    if (!sound) {
      html += menu('Size', 'resolution', {
        source: 'Canvas · ' + size.join(' × '),
        vertical: '9:16 · Reels',
        square: '1:1 · Square',
        portrait: '4:5 · Portrait',
        wide: '16:9 · 1920 × 1080',
        hd: '16:9 · 1280 × 720',
        medium: '1280 px · Long edge',
        small: '854 px · Long edge',
        tiny: '640 px · Long edge',
        preview: '480 px · Long edge',
        custom: 'Custom dimensions',
      })
      if (o.resolution === 'custom') {
        html +=
          input('Width (px)', 'width', 2, 8192) +
          input('Height (px)', 'height', 2, 8192) +
          check('Lock canvas ratio', 'lock')
      }
      html += menu('Framing', 'framing', {
        project: 'Use clip settings',
        fit: 'Fit · keep full image',
        fill: 'Fill · crop edges',
      })
      html += gif
        ? menu('Frame rate', 'gifRate', pairs(['5', '10', '12', '15', '20', '24', '25', '30']))
        : menu('Frame rate', 'fps', pairs(rates))
      html += '<h3>Compression</h3>'
      if (gif)
        html += menu('Palette', 'colors', {
          32: '32 colors',
          64: '64 colors',
          128: '128 colors',
          256: '256 colors',
        })
      else {
        html += menu('Video', 'mode', { quality: 'Quality level', bitrate: 'Target bitrate' })
        html += input('Keyframe interval (s)', 'keyframes', 0.1, 60)
        if (o.mode === 'quality')
          html += `<label class="quality-line">Quality <output>${o.quality}%</output><input id="quality" type="range" min="0" max="100" value="${o.quality}"><small>Smaller file <span>More detail</span></small></label>`
        else
          html +=
            input('Video bitrate (kbps)', 'bitrate', 50, 200000) +
            menu('Rate control', 'rateControl', { variable: 'Variable (VBR)', constant: 'Constant (CBR)' })
      }
    }
    if (!gif) {
      if (!sound) html += check('Include audio', 'include')
      if (audio && !['wav', 'flac'].includes(o.format))
        html += menu(
          'Audio bitrate',
          'audioRate',
          Object.fromEntries([64, 96, 128, 160, 192, 256, 320].map((n) => [n, n + ' kbps'])),
        )
      if (sound)
        html +=
          '<p>Full mix · 48 kHz stereo' + (['wav', 'flac'].includes(o.format) ? ' · Lossless' : '') + '</p>'
    }
    if (!hasVideo && !sound)
      html += '<p>This version needs video. Choose an audio format to export the mix.</p>'
    fields.innerHTML = html
    $('#output-name').value = o.name
    if (!sound && !hasVideo) $('#format').prepend(new Option(formats[o.format], o.format, true, true))
    $('#copy-output').onclick = () => add({ ...o, name: o.name + ' copy' })
    $('#remove-output').onclick = () => {
      outputs.splice(index, 1)
      index = Math.min(index, outputs.length - 1)
      changed()
      draw()
    }
    for (const field of fields.querySelectorAll('input,select')) {
      const key = field.id === 'output-name' ? 'name' : field.id
      if (key === 'width' || key === 'height') field.step = 2
      if (key === 'quality') field.style.setProperty('--fill', o.quality + '%')
      field.oninput = () => {
        if (field.type === 'number' && !field.validity.valid) {
          clearLink()
          info.textContent = 'Check the highlighted value.'
          return
        }
        const v =
          field.type === 'checkbox'
            ? field.checked
            : field.type === 'range' || field.type === 'number'
              ? Number(field.value)
              : field.value
        if (key === 'resolution' && v === 'custom') [o.width, o.height] = dimensions(o, size)
        if (key === 'format' && v === 'gif' && o.resolution === 'source') o.resolution = 'preview'
        o[key] = v
        if (key === 'quality') {
          $('.quality-line output').textContent = v + '%'
          field.style.setProperty('--fill', v + '%')
        }
        if (o.lock && ['height', 'width', 'lock'].includes(key)) {
          if (key === 'height') $('#width').value = o.width = even((o.height * size[0]) / size[1])
          else $('#height').value = o.height = even((o.width * size[1]) / size[0])
        }
        changed()
        if (['format', 'resolution', 'mode', 'include'].includes(key)) draw()
        else refresh()
      }
    }
    refresh()
    if (priorFocus) $('#' + priorFocus)?.focus({ preventScroll: true })
  }
  function jobFor(o) {
    const ext = o.format
    const audioOnly = !!audioFormats[ext]
    const [width, height] = dimensions(o, size)
    if (!audioOnly && !hasVideo) throw Error('Add video or choose an audio format.')
    if (!audioOnly && [width, height].some((n) => n < 2 || n > 8192 || n % 2))
      throw Error('Choose even dimensions from 2 to 8192 pixels.')
    const fps =
      ext === 'gif'
        ? +o.gifRate
        : { 23.976: 24000 / 1001, 29.97: 30000 / 1001, 59.94: 60000 / 1001 }[o.fps] || +o.fps
    return {
      ext,
      width,
      height,
      fps,
      mime: mime[ext],
      audioBitrate: 1000 * Number(o.audioRate),
      keyframes: o.keyframes,
      colors: Number(o.colors),
      duration: audioOnly ? duration : videoDuration,
      quality:
        o.mode === 'bitrate'
          ? { bitrate: Math.round(o.bitrate * 1000), bitrateMode: o.rateControl }
          : { quality: o.quality / 100 },
      clips: audioOnly
        ? []
        : videos.map((c) => {
            const { asset, ...settings } = frame(c, o)
            return { ...settings, file: asset.file }
          }),
    }
  }
  function cancel() {
    controller?.abort()
    controller = null
    body.inert = false
    refresh()
  }
  async function run(batch) {
    if (controller) return cancel()
    if (![...fields.querySelectorAll('input')].every((i) => i.reportValidity())) return
    clearLink()
    const queue = batch ? outputs : [outputs[index]]
    const tasks = []
    for (const o of queue) {
      try {
        tasks.push({ o, job: jobFor(o) })
      } catch (err) {
        info.textContent = o.name + ' · ' + err.message
        return
      }
    }
    controller = new AbortController()
    const { signal } = controller
    body.inert = true
    all.hidden = true
    single.textContent = 'Cancel'
    const files = []
    const used = new Set()
    const mixes = new Map()
    let name
    try {
      for (const [i, { o, job }] of tasks.entries()) {
        name = clean(o.name)
        const progress = (message) => {
          if (!signal.aborted)
            info.textContent = (batch ? i + 1 + ' / ' + tasks.length + ' · ' : '') + message
        }
        progress('Preparing…')
        const audioOnly = !!audioFormats[job.ext]
        if (audioOnly || (o.include && job.ext !== 'gif')) {
          const audible = audio.filter((c) => !c.muted && c.volume && c.at < job.duration)
          if (audible.some((c) => c.asset.unreadable))
            throw Error('Mute the unreadable track or exclude audio.')
          if (audible.some((c) => c.asset.buffer)) {
            progress('Mixing audio…')
            if (!mixes.has(job.duration)) {
              const clips = await prepareSound(context, audible, signal)
              signal.throwIfAborted()
              mixes.set(job.duration, await mix(clips, job.duration))
            }
            signal.throwIfAborted()
            const buffer = mixes.get(job.duration)
            job.samples = [0, 1].map((n) => buffer.getChannelData(n).slice())
          } else if (audioOnly) throw Error('Add or unmute an audio track.')
        }
        const blob = await encode(job, signal, progress)
        signal.throwIfAborted()
        let path = name + '.' + job.ext
        for (let n = 2; used.has(path.toLowerCase()); n++) path = name + '-' + n + '.' + job.ext
        used.add(path.toLowerCase())
        files.push({ name: path, input: blob })
      }
      info.textContent = 'Packaging…'
      const blob = batch ? await downloadZip(files).blob() : files[0].input
      signal.throwIfAborted()
      controller = null
      body.inert = false
      all.hidden = batch || outputs.length < 2
      single.hidden = !batch
      single.textContent = 'Export selected'
      link = document.createElement('a')
      link.className = 'primary'
      link.href = URL.createObjectURL(blob)
      link.download = batch ? clean(project.name) + '.zip' : files[0].name
      link.innerHTML =
        icon('Download') + (batch ? 'Download ZIP' : 'Download ' + outputs[index].format.toUpperCase())
      single.after(link)
      drawIcons()
      info.textContent = 'Ready · ' + (blob.size / 1e6).toFixed(2) + ' MB'
    } catch (err) {
      if (signal.aborted) return
      cancel()
      info.textContent = name + ' · ' + err.message
    }
  }
  single.onclick = () => run(false)
  all.onclick = () => run(true)
  $('#exit-exports').onclick = () => dialog.close()
  dialog.onclose = () => {
    controller?.abort()
    for (const video of images.values()) video.removeEventListener('seeked', proof)
    clearLink()
    dialog.remove()
  }
  dialog.showModal()
  draw()
}
