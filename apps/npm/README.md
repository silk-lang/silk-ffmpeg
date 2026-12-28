# silk-ffmpeg

Reads and plays MP4 with H.264 and AAC, in a page or in Node.js. The demuxer and the decoders are those of [FFmpeg](https://ffmpeg.org) 9.1, ported to Silk, in a WebAssembly
module of 1.5 MB (0.57 MB with gzip) that is loaded when the first file is opened. Where the browser has a decoder for the stream, WebCodecs does the work. No dependencies.

## Play a file

```js
import { Player } from 'silk-ffmpeg/player'

const player = new Player(document.querySelector('canvas'))
await player.open(file)            // a File, a Blob, an address, or bytes
button.onclick = () => player.play()
```

The sound leads and pictures that come too late are left out. `pause`, `seek`, `volume`, `muted`, `currentTime`, `duration`, `state` and the events are described in
[player.d.ts](player.d.ts). The canvas is drawn with WebGL, with the colours, the shape of the pixels and the rotation that the file asks for.

## Read a file

```js
import { open } from 'silk-ffmpeg'

const media = await open('https://example.com/film.mp4')
console.log(media.duration, media.picture, media.sound, media.tags)

await media.seek(12.5)
for await (const picture of media.pictures()) {
  if (picture.time > 13) { picture.close(); break }
  use(await picture.read())        // the planes; or picture.toVideoFrame()
  picture.close()
}
const sound = await media.nextSound()   // { time, samples, sampleRate, channels: [Float32Array, ...] }
await media.close()
```

- **Pictures and sound go at paces of their own.** `nextPicture()` and `nextSound()` do not wait for each other, and `for await (const frame of media)` gives both in the order of time.
- **Only what is needed is read.** An address is read with range requests and a file in pieces. A server without ranges sends the whole file.
  Node.js without JSPI also reads all of it.
- **Decoding runs in a worker.** It needs neither cross-origin isolation nor JSPI. With JSPI, addresses are read ahead. An object with a `read` function of your own needs one of both.
- **Close pictures.** Their memory is used again, and WebCodecs stops when too many are open. `media.close()` ends the worker.

## Which decoder

`open(source, { decoder })` takes `'auto'`, `'webcodecs'` or `'own'`, or one for each kind: `{ picture: 'own', sound: 'auto' }`. With `'auto'` the module goes on where WebCodecs
stops, in the middle of the file and without a gap; `media.picture.decoder` says which one runs, and a `decoder` event when that changes. Frames have the same times in the same
order from both. Pictures of the module are those of FFmpeg bit for bit, and those of the browser too where it decodes without error.
H.264 in RGB is always decoded by the module, since browsers show its colours wrong. HDR is shown without tone mapping when the module decodes it.

WebCodecs also decodes HEVC, VP8, VP9 and AV1 in MP4, where the browser can.

## Another module

`mp4.wasm` (default) knows MP4, H.264 and AAC. `webm.wasm` (856 KB, 332 KB with gzip) knows Matroska/WebM, VP9 and Opus:

```js
const media = await open('https://example.com/film.webm', { module: 'webm' })
```

It is also exported as `silk-ffmpeg/webm.wasm` and built with `silk build --target webm`. A module with other formats is built from the
[source](https://github.com/silk-lang/silk-ffmpeg/tree/main/apps/npm): change `LINKED` in `src/main.silk` and the dependencies in `silk.toml`, and run `silk build`. Give it with
`open(source, { module: new URL('./other.wasm', import.meta.url) })`. `apps/web` of the repository builds one with everything that is ported.

## Bundlers and servers

The package finds its worker and its modules with `new URL('./worker.js', import.meta.url)`, `new URL('./mp4.wasm', import.meta.url)` and `new URL('./webm.wasm', import.meta.url)`, which Vite, webpack, Parcel and Rollup with its
asset plugins understand. Without a bundler it works from any server, best one that sends `.wasm` as `application/wasm`.

## Licence

LGPL 2.1 or later, as FFmpeg: see COPYING.LGPLv2.1 and NOTICE. Not made or endorsed by the FFmpeg project. The source of `mp4.wasm` and `webm.wasm` is at
<https://github.com/silk-lang/silk-ffmpeg>. H.264 and AAC can be under patents where you are.
