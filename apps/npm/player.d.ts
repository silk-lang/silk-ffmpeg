import type { Color, Media, OpenOptions, Picture, Source } from './index.js'
export { MediaError } from './index.js'

/**
 * Plays a file on a canvas, with sound. Events: `state`, `open`, `time` (about five times a second), `volume`, and `decoder` when the module took over
 * from WebCodecs. The canvas gets the size of the picture; how large it is on the page is up to the style of the page, such as `object-fit: contain`.
 */
export class Player extends EventTarget {
  constructor(canvas: HTMLCanvasElement)
  readonly media: Media | null
  readonly state: 'empty' | 'loading' | 'seeking' | 'paused' | 'waiting' | 'playing' | 'ended' | 'failed'
  readonly error: Error | null
  readonly paused: boolean
  /** Seconds from the start of the file. */
  readonly currentTime: number
  readonly duration: number
  /** 0 to 1. */
  volume: number
  muted: boolean
  readonly renderer: 'WebGL' | '2D canvas' | null
  /** Pictures that were shown, and those that the player got too late. */
  readonly shown: number
  readonly late: number

  /** Opens a file and shows its first picture. A file that was open is closed. */
  open(source: Source, options?: OpenOptions): Promise<Media>
  /** False when the browser does not let the page make sound before a click or a key. */
  play(): Promise<boolean>
  pause(): void
  seek(seconds: number): Promise<void>
  /** Gives everything back. */
  close(): Promise<void>
}

/** Shows single pictures on a canvas, without a player. */
export class Renderer {
  constructor(canvas: HTMLCanvasElement | OffscreenCanvas)
  readonly name: 'WebGL' | '2D canvas'
  /** Whether WebGL shows pictures of this format. */
  static canShow(format: string): boolean
  /** Shows a picture and closes the one before. `matrix` is that of the track. */
  draw(picture: Picture, matrix?: readonly [number, number, number, number]): void
  close(): void
}
export type { Color }
