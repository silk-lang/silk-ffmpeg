/** What goes wrong. */
export class MediaError extends Error {
  /**
   * - `source`: the bytes cannot be read.
   * - `format`: no format of the module fits the file.
   * - `unsupported`: a codec that neither the module nor the browser decodes, or a browser that cannot do what is asked.
   * - `decoder`, `seek`, `memory`: the module could not go on.
   * - `browser`: WebCodecs stopped, and the caller wanted nothing else.
   * - `module`: the module could not be loaded, or belongs to another version of this package.
   * - `argument`, `closed`: how a function was called.
   * - `internal`: a defect of this package.
   */
  readonly code: 'source' | 'format' | 'unsupported' | 'decoder' | 'seek' | 'memory' | 'browser' | 'module' | 'argument' | 'closed' | 'internal'
}

/** Bytes that the page has in its own way. `read` gives some bytes from `at` on, at most `length`, and none at the end. */
export interface ByteSource {
  /** The size of the file, when it is known. */
  size?: number
  read(at: number, length: number): Uint8Array | Promise<Uint8Array>
}
/** An address with what a request for it needs. */
export interface UrlSource { url: string | URL; headers?: Record<string, string>; credentials?: RequestCredentials }

export type Source = string | URL | UrlSource | Blob | ArrayBuffer | SharedArrayBuffer | ArrayBufferView | ByteSource

/** `auto` takes WebCodecs where the browser has a decoder for the stream, and the module otherwise or when WebCodecs stops in the middle. */
export type DecoderChoice = 'auto' | 'webcodecs' | 'own'

export interface OpenOptions {
  /** `'mp4'` (the default, `mp4.wasm`), `'webm'` (`webm.wasm`: Matroska/WebM, VP9, Opus), or another module: its address, its bytes, or what `WebAssembly.compile` gives. A module holds what it was built with. */
  module?: 'mp4' | 'webm' | string | URL | WebAssembly.Module | ArrayBuffer | ArrayBufferView
  decoder?: DecoderChoice | { picture?: DecoderChoice; sound?: DecoderChoice }
  /** The tracks to read, by their `index`, or false for none. Otherwise the ones that a person most likely wants. */
  tracks?: { picture?: number | false; sound?: number | false }
  /** How many frames wait in front. 4 pictures and 48 pieces of sound unless it is said here. */
  ahead?: { picture?: number; sound?: number }
  /** Moves bytes to the worker instead of copying them. The page cannot use them any more then. */
  transfer?: boolean
  /** False runs everything in the calling thread, for programs without workers. */
  worker?: boolean
  /** Ends the file. */
  signal?: AbortSignal
}

/** Numbers of ISO/IEC 23091-2, 2 or 0 when the file does not say it. `range` is 1 for 16 to 235 and 2 for 0 to 255. `location` is `AVChromaLocation`. */
export interface Color { range: number; primaries: number; transfer: number; matrix: number; location: number }

export interface Track {
  readonly index: number
  readonly kind: 'picture' | 'sound' | 'text' | 'data' | 'attachment'
  /** The name of FFmpeg, such as `h264` or `aac`. */
  readonly codec: string
  readonly profile: number
  readonly level: number
  /** In seconds. */
  readonly start: number | null
  readonly duration: number | null
  readonly tags: Record<string, string>
  readonly isDefault: boolean
  /** Whether it is a picture for the cover and no film. */
  readonly isCover: boolean
}
export interface PictureTrack extends Track {
  readonly kind: 'picture'
  readonly width: number
  readonly height: number
  readonly frameRate: number
  /** Width of a pixel by its height. */
  readonly pixelAspect: number
  /** How a player turns the picture: degrees with the clock. */
  readonly rotation: number
  /** The same as a matrix, also for mirrored pictures: `x' = a x + c y` and `y' = b x + d y`, with y downwards. */
  readonly matrix: readonly [a: number, b: number, c: number, d: number]
  readonly color: Color
}
export interface SoundTrack extends Track { readonly kind: 'sound'; readonly sampleRate: number; readonly channels: number }
export type AnyTrack = PictureTrack | SoundTrack | (Track & { readonly kind: 'text' | 'data' | 'attachment' })

/** What decodes a track, and why it is not WebCodecs any more when that stopped. */
export interface Decoded { readonly decoder: 'webcodecs' | 'own'; readonly reason?: MediaError }

export interface Plane { data: Uint8Array; stride: number; rowSize: number; rows: number }

/** A decoded picture. Close it when it is not needed any more: WebCodecs stops when too many pictures are open. */
export class Picture {
  readonly kind: 'picture'
  /** In seconds, as the file has it: files can start at another time than 0. */
  readonly time: number
  readonly duration: number
  readonly width: number
  readonly height: number
  readonly isKey: boolean
  readonly pixelAspect: number
  readonly color: Color
  /** The name of FFmpeg, such as `yuv420p` or `yuv420p10le`. Null when the browser does not say it. */
  readonly format: string | null
  /** Of the module's decoder. */
  readonly planes: Plane[] | null
  /** Of WebCodecs. */
  readonly frame: VideoFrame | null
  /** The planes, whatever decoded the picture. */
  read(): Promise<{ format: string; planes: Plane[] }>
  /** A copy for the APIs that take a VideoFrame. The caller closes it. */
  toVideoFrame(): VideoFrame
  close(): void
}
/** A piece of sound, usually 1024 samples. The channels are in the order of FFmpeg: left, right, centre, low, back or side. */
export class Sound {
  readonly kind: 'sound'
  readonly time: number
  readonly duration: number
  readonly sampleRate: number
  readonly samples: number
  readonly channels: Float32Array[]
  close(): void
}

/**
 * An open file. Events: `decoder` when a decoder took over from WebCodecs, `damage` when parts of the file could not be decoded.
 * Nothing is decoded before the first call of `nextPicture` or `nextSound`.
 */
export class Media extends EventTarget {
  private constructor()
  /** The names of the format in FFmpeg. */
  readonly format: string
  /** When the first frame starts. */
  readonly start: number
  readonly duration: number | null
  readonly tags: Record<string, string>
  readonly tracks: AnyTrack[]
  /** The tracks that are read. */
  readonly picture: (PictureTrack & Decoded) | null
  readonly sound: (SoundTrack & Decoded) | null
  /** Why a kind of track that the file has is not read. */
  readonly problems: { picture?: MediaError; sound?: MediaError }
  /** Packets that the module's decoder could not decode up to the end, and what ended the file before its time. */
  readonly damage: { packets: number; end: string | null }

  /** The next picture in the order in which they are shown, null at the end. */
  nextPicture(): Promise<Picture | null>
  nextSound(): Promise<Sound | null>
  pictures(): AsyncGenerator<Picture, void>
  sounds(): AsyncGenerator<Sound, void>
  /** Both, in the order of their times. */
  [Symbol.asyncIterator](): AsyncGenerator<Picture | Sound, void>

  /**
   * Goes on from `seconds`: the picture that is shown at that time comes first, and the piece of sound that is heard. Without `exact` it is the key
   * frame before, which comes sooner. `only` leaves the other kind where it is. When a call comes before the last one has ended, only the later one counts.
   */
  seek(seconds: number, options?: { exact?: boolean; only?: 'picture' | 'sound' }): Promise<void>
  /** Tells which time is heard now, so that pictures that come too late are left out before they are copied. Null when nothing plays. */
  setClock(seconds: number | null, rate?: number): void
  /** Ends the decoders and gives all memory back. */
  close(): Promise<void>
}

/** Opens a file. */
export function open(source: Source, options?: OpenOptions): Promise<Media>
