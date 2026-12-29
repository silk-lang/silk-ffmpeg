# Silk Media playground

[page.silk](page.silk) renders the landing page with Loom. [site.js](site.js) handles local files, playback and controls. [process.js](process.js) runs exports in a dedicated worker. Cancelling terminates that worker and selecting another file revokes the old object URLs.

## Build

Use Node 24 and Silk release `13309-e25b5613ef73`. Clone [silk-modules](https://github.com/silk-lang/silk-modules/tree/d003dc01d1839c4338c5a212aab7ac05ac2c3b83) beside this repository or set `SILK_MODULES` to the absolute path of that checkout. From `apps/site` run

```sh
npm ci
npm run build
npm run dev
```

Open http://localhost:4173. Rebuild after changes and restart the development server. Files in `out/dist` are generated. The sample is a 12-second edit of [Zlatin Georgiev’s Dolomites footage](https://www.pexels.com/video/15708456/) with synthesized wind.

## What runs in the browser

- Audio extraction to WAV or FLAC and muted stream copies use this repository’s LGPL [WebAssembly command line](../web). The module loads only for these actions. WAV and muted copies can fall back to the browser if the module cannot read the stream.
- The port has no H.264 or VP9 encoder. Video conversions use WebCodecs and Mediabunny. Browser codec support varies by platform. Exports select the primary video and audio tracks. Crop position is relative to the area left after the aspect ratio is applied. Resize preserves proportions with even pixel dimensions.
- Ogg uses Opus. GIFs use gifenc and are limited to 15 seconds. Snapshots use the browser canvas. Keep clips short since outputs live in memory.

## Test

Run `npm test` after building. The tests use Playwright, Chromium with H.264 playback and encoding, and ffprobe. Set `CHROMIUM_PATH` for a system browser and `SITE_URL` to test a deployment instead of starting Wrangler.

## Deploy

[The workflow](../../.github/workflows/media-site.yml) deploys an assets-only Worker named `silk-media-preview` on workers.dev using the same production environment, API token secret and account ID variable as the docs site. Changes to this folder or its workflow on `site/silk-media` or `main` trigger a build. To deploy an existing build with a local Cloudflare login use `npm run deploy`.

Before announcing the package, check the name, repository links, install command and import example in `page.silk` against [the npm manifest](../npm/package.json). Remove the robots directive in `build.mjs` and the equivalent header in `public/_headers` when ready for indexing.
