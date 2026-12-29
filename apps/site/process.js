import { clipDuration, sourceTime } from './timing.js'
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
import { layoutVideo, layersAt, composite } from './transitions.js'

const formats = {
  webm: WebMOutputFormat,
  mp4: Mp4OutputFormat,
  mov: MovOutputFormat,
  mkv: MkvOutputFormat,
  wav: WavOutputFormat,
  ogg: OggOutputFormat,
}

async function encodeAudio(samples, opus, bitrate = 160000) {
  const output = new Output({
    format: opus ? new OggOutputFormat() : new WavOutputFormat(),
    target: new BufferTarget(),
  })
  const source = new AudioSampleSource(opus ? { codec: 'opus', bitrate } : { codec: 'pcm-s16' })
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

async function silk(audio, ext, bitrate, video) {
  postMessage({ status: 'Encoding audio with Silk…' })
  const av = await Module.load(await WebAssembly.compileStreaming(fetch('/av.wasm')))
  const output = 'mix.' + ext
  const args = video
    ? ['-i', 'scene.mp4', '-i', 'mix.wav', '-map', '0:v', '-map', '1:a', '-c:v', 'copy']
    : ['-i', 'mix.wav']
  const inputs = { 'mix.wav': fromBytes(new Uint8Array(audio)) }
  if (video) inputs['scene.mp4'] = fromBytes(new Uint8Array(video))
  const { code, files, log } = await av.run(
    [
      ...args,
      '-c:a',
      ext === 'flac' ? 'flac' : 'aac',
      ...(ext === 'flac' ? [] : ['-b:a', String(bitrate)]),
      output,
    ],
    inputs,
  )
  if (code || !files[output]?.length) throw Error(log.join(' ') || 'Audio encoding failed. Try WebM or WAV.')
  return files[output]
}

// A decoder belongs to a timeline clip. Split clips may read separate
// positions of the very same source file during a dissolve.
async function* readFrames(clip, frame, fps) {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(clip.file) })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track || !(await track.canDecode())) {
      throw Error('Cannot decode ' + clip.file.name + ' in this browser.')
    }
    const sink = new CanvasSink(track, { poolSize: 2 })
    const end = clip.at + clipDuration(clip)
    const first = await track.getFirstTimestamp()
    function* positions() {
      for (let n = frame; n / fps < end; n++) {
        yield Math.max(first, sourceTime(clip, n / fps))
      }
    }
    for await (const item of sink.canvasesAtTimestamps(positions())) {
      if (!item) throw Error('No frame found in ' + clip.file.name)
      yield item.canvas
    }
  } finally {
    input.dispose()
  }
}

async function frames(job, canvas, add) {
  const { clips, fps } = job
  const duration = layoutVideo(clips)
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: job.ext === 'gif' })
  const readers = new Map()
  const images = new Map()
  try {
    // A single clock across all cuts prevents rounding drift. Retire each
    // source immediately after its last frame, including at hard cuts.
    for (let frame = 0; frame / fps < duration - 1e-9; frame++) {
      const time = frame / fps
      const layers = layersAt(clips, time)
      for (const [clip, reader] of readers) {
        if (layers.some((layer) => layer.clip === clip)) continue
        await reader.return()
        readers.delete(clip)
        images.delete(clip)
      }
      for (const { clip } of layers) {
        if (!readers.has(clip)) readers.set(clip, readFrames(clip, frame, fps))
        const { value } = await readers.get(clip).next()
        if (!value) throw Error('Missing video frame in ' + clip.file.name)
        images.set(clip, value)
      }
      composite(ctx, layers, (clip) => images.get(clip))
      await add(ctx, time, Math.min(1 / fps, duration - time))
      if (frame % 5 === 0)
        postMessage({ status: 'Rendering · ' + Math.min(99, Math.round((100 * time) / duration)) + '%' })
    }
  } finally {
    await Promise.all(Array.from(readers.values(), (reader) => reader.return()))
  }
}

async function encode(job) {
  const { ext, width, height, fps, samples, quality } = job
  if (ext === 'gif') {
    const gif = GIFEncoder()
    await frames(job, new OffscreenCanvas(width, height), (ctx, time, length) => {
      const rgba = ctx.getImageData(0, 0, width, height).data
      const palette = quantize(rgba, job.colors)
      // GIF stores centiseconds, and many players reset 0–1 cs to 10 cs.
      const delay = Math.max(2, Math.round((time + length) * 100) - Math.round(time * 100)) * 10
      gif.writeFrame(applyPalette(rgba, palette), width, height, { palette, delay })
    })
    gif.finish()
    return gif.bytes()
  }
  if (['wav', 'ogg', 'flac', 'm4a'].includes(ext)) {
    const audio = await encodeAudio(samples, ext === 'ogg', job.audioBitrate)
    return ext === 'wav' || ext === 'ogg' ? audio : silk(audio, ext, job.audioBitrate)
  }
  const web = ext === 'webm' || ext === 'mkv'
  const output = new Output({ format: new formats[ext](), target: new BufferTarget() })
  const canvas = new OffscreenCanvas(width, height)
  const video = new CanvasSource(canvas, {
    codec: web ? 'vp9' : 'avc',
    quality: new Quality(quality),
    keyFrameInterval: job.keyframes,
  })
  // A constant-rate hint snaps a partial last frame to the nearest whole
  // frame. Keep its actual duration when trimming between frame boundaries.
  const frameCount = job.duration * fps
  output.addVideoTrack(video, Math.abs(frameCount - Math.round(frameCount)) < 1e-8 ? { frameRate: fps } : {})
  const sound = web && samples ? new AudioSampleSource({ codec: 'opus', bitrate: job.audioBitrate }) : null
  if (sound) output.addAudioTrack(sound)
  await output.start()
  const render = async () => {
    await frames(job, canvas, (_, time, length) => video.add(time, length))
    video.close()
  }
  await Promise.all([render(), sound ? feedAudio(sound, samples) : null])
  await output.finalize()
  const buffer = output.target.buffer
  if (!web && samples) return silk(await encodeAudio(samples, false), ext, job.audioBitrate, buffer)
  return buffer
}

onmessage = async ({ data }) => {
  try {
    if (data.tempo) {
      // Keep each atempo stage inside the high-quality 0.5–2 range.
      const stages = Math.max(1, Math.ceil(Math.abs(Math.log2(data.tempo))))
      const filters = Array(stages).fill('atempo=' + Math.pow(data.tempo, 1 / stages).toFixed(8))
      const input = await encodeAudio(data.samples, false)
      const av = await Module.load(await WebAssembly.compileStreaming(fetch('/av.wasm')))
      const { code, files } = await av.run(['-i', 'source.wav', '-af', filters.join(','), 'result.wav'], {
        'source.wav': fromBytes(new Uint8Array(input)),
      })
      if (code || !files['result.wav']?.length)
        throw Error('Cannot preserve pitch for this clip. Turn off Keep pitch or try a longer clip.')
      const wav = files['result.wav'].slice().buffer
      postMessage({ wav }, [wav])
      return
    }
    const bytes = await encode(data)
    if (!bytes?.byteLength) throw Error('Empty export. Try another format.')
    postMessage({ blob: new Blob([bytes], { type: data.mime }) })
  } catch (e) {
    postMessage({ error: e.message || 'Could not process this file.' })
  }
}
