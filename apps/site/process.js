import { GIFEncoder, quantize, applyPalette } from 'gifenc'
import {
  ALL_FORMATS,
  Input,
  BlobSource,
  CanvasSink,
  Output,
  BufferTarget,
  Quality,
  CanvasSource,
  AudioSample,
  AudioSampleSource,
  Mp4OutputFormat,
  WebMOutputFormat,
  MkvOutputFormat,
  MovOutputFormat,
  OggOutputFormat,
  WavOutputFormat,
} from 'mediabunny'
import { Module, fromBytes } from '../web/av.mjs'
import { draw } from './render.js'

const formats = {
  webm: WebMOutputFormat,
  mp4: Mp4OutputFormat,
  mov: MovOutputFormat,
  mkv: MkvOutputFormat,
  wav: WavOutputFormat,
  ogg: OggOutputFormat,
}

async function encodeAudio(samples, opus) {
  const output = new Output({
    format: opus ? new OggOutputFormat() : new WavOutputFormat(),
    target: new BufferTarget(),
  })
  const source = new AudioSampleSource(opus ? { codec: 'opus', bitrate: 160000 } : { codec: 'pcm-s16' })
  output.addAudioTrack(source)
  await output.start()
  await feedAudio(source, samples)
  await output.finalize()
  return output.target.buffer
}

async function feedAudio(source, samples) {
  const [left, right] = samples
  for (let i = 0; i < left.length; i += 48000) {
    const end = Math.min(i + 48000, left.length)
    const data = new Float32Array((end - i) * 2)
    data.set(left.subarray(i, end))
    data.set(right.subarray(i, end), end - i)
    const sample = new AudioSample({
      format: 'f32-planar',
      data,
      numberOfChannels: 2,
      sampleRate: 48000,
      timestamp: i / 48000,
    })
    try {
      await source.add(sample)
    } finally {
      sample.close()
    }
  }
  source.close()
}

async function silk(audio, ext, video) {
  postMessage({ status: 'Encoding audio with Silk…' })
  const av = await Module.load(await WebAssembly.compileStreaming(fetch('/av.wasm')))
  const output = 'mix.' + ext
  const args = video
    ? ['-i', 'scene.mp4', '-i', 'mix.wav', '-map', '0:v', '-map', '1:a', '-c:v', 'copy']
    : ['-i', 'mix.wav']
  const inputs = { 'mix.wav': fromBytes(new Uint8Array(audio)) }
  if (video) inputs['scene.mp4'] = fromBytes(new Uint8Array(video))
  const { code, files, log } = await av.run(
    [...args, '-c:a', ext === 'flac' ? 'flac' : 'aac', output],
    inputs,
  )
  if (code || !files[output]?.length) throw Error(log.join(' ') || 'Audio encoding failed. Try WebM or WAV.')
  return files[output]
}

async function frames(job, add) {
  const { clips, duration, fps, width, height } = job
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: job.ext === 'gif' })
  let frame = 0
  for (const clip of clips) {
    const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(clip.file) })
    try {
      const track = await input.getPrimaryVideoTrack()
      if (!track || !(await track.canDecode()))
        throw Error('Cannot decode ' + clip.file.name + ' in this browser.')
      const sink = new CanvasSink(track, { poolSize: 2 })
      // Keep a single frame clock across scene boundaries to avoid timing drift.
      const end = clip.at + clip.end - clip.start
      const first = await track.getFirstTimestamp()
      function* positions() {
        for (let n = frame; n / fps < end - 1e-7; n++) {
          yield Math.max(first, clip.start + n / fps - clip.at)
        }
      }
      for await (const item of sink.canvasesAtTimestamps(positions())) {
        if (!item) throw Error('No frame found in ' + clip.file.name)
        draw(ctx, item.canvas, clip)
        await add(ctx, frame / fps, Math.min(1 / fps, duration - frame / fps))
        frame++
        if (frame % 5 === 0)
          postMessage({
            status: 'Rendering · ' + Math.min(99, Math.round((100 * frame) / (duration * fps))) + '%',
          })
      }
    } finally {
      input.dispose()
    }
  }
}

async function encode(job) {
  const { ext, width, height, fps, samples, quality } = job
  if (ext === 'gif') {
    const gif = GIFEncoder()
    await frames(job, (ctx) => {
      const rgba = ctx.getImageData(0, 0, width, height).data
      const palette = quantize(rgba, 128)
      gif.writeFrame(applyPalette(rgba, palette), width, height, { palette, delay: 100 })
    })
    gif.finish()
    return gif.bytes()
  }
  if (['wav', 'ogg', 'flac', 'm4a'].includes(ext)) {
    const audio = await encodeAudio(samples, ext === 'ogg')
    return ext === 'wav' || ext === 'ogg' ? audio : silk(audio, ext)
  }
  const web = ext === 'webm' || ext === 'mkv'
  const output = new Output({ format: new formats[ext](), target: new BufferTarget() })
  const canvas = new OffscreenCanvas(width, height)
  const video = new CanvasSource(canvas, {
    codec: web ? 'vp9' : 'avc',
    quality:
      quality === 'compact'
        ? new Quality({ bitrate: Math.round(width * height * 0.65) })
        : new Quality(quality),
  })
  output.addVideoTrack(video, { frameRate: fps })
  const sound = web && samples ? new AudioSampleSource({ codec: 'opus', bitrate: 160000 }) : null
  if (sound) output.addAudioTrack(sound)
  await output.start()
  const render = async () => {
    await frames(job, async (ctx, time, length) => {
      canvas.getContext('2d').drawImage(ctx.canvas, 0, 0)
      await video.add(time, length)
    })
    video.close()
  }
  await Promise.all([render(), sound ? feedAudio(sound, samples) : null])
  await output.finalize()
  const buffer = output.target.buffer
  if (!web && samples) return silk(await encodeAudio(samples, false), ext, buffer)
  return buffer
}

onmessage = async ({ data }) => {
  try {
    const bytes = await encode(data)
    if (!bytes?.byteLength) throw Error('Empty export. Try another format.')
    postMessage({ blob: new Blob([bytes], { type: data.mime }) })
  } catch (e) {
    postMessage({ error: e.message || 'Could not process this file.' })
  }
}
