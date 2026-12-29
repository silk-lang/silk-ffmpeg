import { GIFEncoder, quantize, applyPalette } from 'gifenc'
import {
  ALL_FORMATS,
  CanvasSink,
  Input,
  BlobSource,
  Output,
  BufferTarget,
  Conversion,
  Quality,
  WebMOutputFormat,
  Mp4OutputFormat,
  MovOutputFormat,
  MkvOutputFormat,
  WavOutputFormat,
  OggOutputFormat,
} from 'mediabunny'

const formats = {
  webm: WebMOutputFormat,
  mp4: Mp4OutputFormat,
  mov: MovOutputFormat,
  mkv: MkvOutputFormat,
  wav: WavOutputFormat,
  ogg: OggOutputFormat,
}

async function silkExport({ file, tool, ext }) {
  const { Module, fromBytes } = await import('../web/av.mjs')
  const module = await WebAssembly.compileStreaming(fetch('/av.wasm'))
  const av = await Module.load(module)
  const output = 'output.' + ext
  const flags =
    tool === 'Mute' ? ['-an', '-c:v', 'copy'] : ['-vn', '-c:a', ext === 'flac' ? 'flac' : 'pcm_s16le']
  const { code, files, log } = await av.run(['-i', 'input', ...flags, output], {
    input: fromBytes(new Uint8Array(await file.arrayBuffer())),
  })
  if (code || !files[output]?.length) throw Error(log.join(' ') || 'No matching stream.')
  return files[output]
}

async function gifExport(input, { start, end, width, height }) {
  const track = await input.getPrimaryVideoTrack()
  const sink = new CanvasSink(track, { width, height, fit: 'contain', poolSize: 2 })
  const gif = GIFEncoder()
  const times = Array.from({ length: Math.ceil((end - start) * 10) }, (_, i) => start + i / 10)
  let written = 0
  for await (const frame of sink.canvasesAtTimestamps(times)) {
    if (!frame) continue
    const rgba = frame.canvas.getContext('2d').getImageData(0, 0, width, height).data
    const palette = quantize(rgba, 128)
    gif.writeFrame(applyPalette(rgba, palette), width, height, { palette, delay: 100 })
    postMessage({ progress: Math.round((100 * ++written) / times.length) })
  }
  if (!written) throw Error('No frames in this range.')
  gif.finish()
  return gif.bytes()
}

async function convert(job) {
  const { file, tool, ext, video, trim, quality } = job
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) })
  const audioOnly = tool === 'Audio'
  try {
    if (tool === 'GIF') return await gifExport(input, job.gif)
    if (tool === 'Compress') video.quality = new Quality({ bitrate: job.bitrate })
    if (audioOnly && !(await input.getPrimaryAudioTrack())) throw Error('This video has no audio track.')
    if (ext === 'flac' || ext === 'wav' || tool === 'Mute') {
      try {
        return await silkExport(job)
      } catch {
        if (ext === 'flac') throw Error('The Silk module could not decode this audio. Try WAV.')
        // The browser may support streams that the port cannot read yet.
      }
    }
    const output = new Output({ format: new formats[ext](), target: new BufferTarget() })
    if (tool === 'Convert') {
      video.codec = ext === 'webm' || ext === 'mkv' ? 'vp9' : 'avc'
      video.quality = new Quality(quality.toLowerCase())
      video.forceTranscode = true
    }
    const conversion = await Conversion.init({
      input,
      output,
      tracks: 'primary',
      trim,
      video: audioOnly ? { discard: true } : video,
      audio:
        tool === 'Mute' ? { discard: true } : audioOnly ? { codec: ext === 'ogg' ? 'opus' : 'pcm-s16' } : {},
      showWarnings: false,
    })
    const lost = conversion.discardedTracks.find((t) => t.reason !== 'discarded_by_user')
    if (!conversion.isValid || lost) {
      if (lost?.track.isAudioTrack())
        throw Error('Audio codec unavailable. Try WebM or mute the video first.')
      throw Error('This browser lacks a required codec. Try WebM or another browser.')
    }
    conversion.onProgress = (fraction) => postMessage({ progress: Math.round(100 * fraction) })
    await conversion.execute()
    return output.target.buffer
  } finally {
    input.dispose()
  }
}

onmessage = async ({ data }) => {
  try {
    const bytes = await convert(data)
    if (!bytes?.byteLength) throw Error('Empty export. Try another format.')
    postMessage({ blob: new Blob([bytes], { type: data.mime }) })
  } catch (e) {
    postMessage({ error: e.message || 'Could not process this file.' })
  }
}
