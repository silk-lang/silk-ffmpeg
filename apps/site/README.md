# Silk Media editor

[page.silk](page.silk) renders the landing page with Loom. [site.js](site.js) controls the timelines and keeps separate video and audio projects in memory. The first import replaces the demo. Further imports add media to the active project. Clearing a project releases its object URLs. Export before closing the tab.

## Build

Use Node 24 and Silk release `13309-e25b5613ef73`. Clone [silk-modules](https://github.com/silk-lang/silk-modules/tree/d003dc01d1839c4338c5a212aab7ac05ac2c3b83) beside this repository or set `SILK_MODULES` to the absolute path of that checkout. From `apps/site` run

```sh
npm ci
npm run build
npm run dev
```

Open http://localhost:4173. Rebuild after changes and restart the development server. Files in `out/dist` are generated.

## Editing

- Video scenes play end to end. Drag to reorder, drag the handles to trim or split at the playhead. Set a canvas ratio, then zoom and drag the preview to frame the crop. Export renders the sequence to one file.
- Audio clips can overlap. Shift a clip by dragging it or editing its start position. Set pan, volume and fades independently. Record requests microphone access when clicked. **Use mix in video** renders a copy of the mix at the start of the video. Use it again to update the soundtrack after changing the mix.
- Space toggles playback. Arrow keys seek, and Shift increases the step to one second. Ctrl/Cmd+Z undoes edits. Add Shift to redo.

## Processing and privacy

[media.js](media.js) schedules the same Web Audio graph for playback and offline rendering. [render.js](render.js) shares the crop, rotation, flip and scale across preview, stills and export. Video frames are sampled against a single output clock across scene boundaries.

[process.js](process.js) uses Mediabunny and WebCodecs to read and encode video in a worker. Cancelling terminates that worker. The port’s [WebAssembly command line](../web) encodes AAC for MP4, MOV and M4A, combines video with sound and encodes FLAC. WebM and MKV use VP9 with Opus. GIFs use gifenc. Codec support depends on the browser.

Static code, fonts, demo assets and the optional WebAssembly module load from the same origin. Media files, microphone recordings, edits and generated downloads stay local. Audio is decoded into memory, and the full exported file also needs to fit into memory. Short projects work best.

The video demo uses edited footage of the [Dolomites](https://www.pexels.com/video/15708456/), [Moraine Lake](https://www.pexels.com/video/20600550/) and [sunset](https://www.pexels.com/video/17694508/) with synthesized wind. The audio demo layers an original instrumental generated with OpenAI Sound over wind. See the generated credits for attribution.

## Test

Run `npm test` after building. The tests use Playwright, Chromium with H.264 playback and encoding, ffprobe and ffmpeg. Set `CHROMIUM_PATH` for a system browser and `SITE_URL` to test a deployment instead of starting Wrangler.

## Deploy

[The workflow](../../.github/workflows/media-site.yml) deploys an assets-only Worker named `silk-media-preview` on workers.dev using the same production environment, API token secret and account ID variable as the docs site. Changes to this folder or its workflow on `site/silk-media` or `main` trigger a build. To deploy an existing build with a local Cloudflare login use `npm run deploy`.

Before announcing the package, check the name, repository links, install command and import example in `page.silk` against [the npm manifest](../npm/package.json). Remove the robots directive in `build.mjs` and the equivalent header in `public/_headers` when ready for indexing.
