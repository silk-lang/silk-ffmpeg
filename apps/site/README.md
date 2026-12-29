# Silk Media editor

[page.silk](page.silk) renders the landing page with Loom. [site.js](site.js) combines video, separate audio and recordings on one timeline. Use **Import media** to replace the demo. Dropping files directly on the demo timeline or recording over it saves a local copy of that edit. Further imports add media to the active project. Open the project menu to rename, duplicate, switch or delete projects. Choose **Save copy** to keep edits to the demo.

[workspace.js](workspace.js) and [projects.js](projects.js) save source files and edits to IndexedDB in this browser. Wait for **Saved locally** before closing the page. The last project reopens on the same device and origin. Undo history lasts for the current tab. Private browsing, storage limits, eviction and clearing site data can affect saved copies. Keep the original media.

## Build

Use Node 24 and Silk release `13309-e25b5613ef73`. Clone [silk-modules](https://github.com/silk-lang/silk-modules/tree/d003dc01d1839c4338c5a212aab7ac05ac2c3b83) beside this repository or set `SILK_MODULES` to the absolute path of that checkout. From `apps/site` run

```sh
npm ci
npm run build
npm run dev
```

Open http://localhost:4173. Rebuild after changes and restart the development server. Files in `out/dist` are generated.

## Editing

Open [the standalone editor](https://silk-media-preview.juliaortiz-js.workers.dev/#editor) or click **Expand editor** to use the whole window. F toggles views. Escape closes a menu or dialog first, then returns to the page. Switching views preserves the current edit, playhead and zoom.

- Drag a filmstrip to reorder scenes. Scrub the waveform or ruler, then drag a handle to trim. Trim fields show seconds in the source file. A trim leaves pixels per second unchanged. **Fit timeline** resets the view. Select a clip and use **Delete** to remove it from the timeline. The library keeps the source. Click **+** to add another copy.
- **Crop** works on the original frame. Drag to make a selection, move or resize the rectangle, or enter source pixels. Apply the crop to the selected clip or also resize the project canvas. Fit and Fill preserve proportions. Drag the preview to position the image or enter offsets in canvas pixels from the center.
- Select **Fades** for a fade from or to black. Click the button between scenes to adjust their crossfade. Each crossfade overlaps picture and sound, shortening the project by the overlap. Click **Preview fade** to play the transition closest to the playhead.
- **Speed** accepts 0.25× to 8× on individual video and audio clips. Changing speed keeps the trim points and retimes the filmstrip and waveform. **Keep pitch** uses the Silk WebAssembly `atempo` filter on the trimmed audio in a worker before playback or export. The first playback can take longer. Clear the checkbox to let pitch follow speed.
- Click **+ Audio track** to create an empty track. Drop files or drag library items to the timeline. Video snaps to the nearest cut. Audio starts at the drop time. Click an empty track to choose a file. **Record** requests microphone access and places the recording at the starting playhead position.
- Several clips can share a track. Drag sounds between rows or choose **Track** in the clip inspector. Overlapping sounds use separate tracks. Splitting a clip keeps both pieces on the same track. **Hide video** switches to waveforms. **Audio → Separate audio** moves a scene’s sound onto an audio track and mutes the original.
- Click a track name for its name, volume, pan and removal controls. The track fader adjusts the whole track during playback. **M** mutes a track. **S** solos one or more tracks. Each clip retains its own volume, pan, fades and timing. Track settings apply during playback and export.
- Space toggles playback. Arrow keys step by 1/30 second, and Shift increases the step to one second. Use S to split, I or O to trim at the playhead, and Backspace or Delete to remove a clip. Press ? for the shortcut list. Ctrl/Cmd+Z undoes edits. Add Shift to redo.

## Export

[exports.js](exports.js) keeps a list of outputs for each project. Use **Add output** for social sizes, GIFs and audio mixes, or duplicate an output and change its name and settings. Each video version can have its own dimensions, framing, frame rate preset, quality or target bitrate, rate control, keyframe interval and audio settings. Target file sizes are estimates. Video ends with the final scene. Audio-only exports cover the whole timeline.

Use **Export selected** for a single file or **Export all** to render each output in turn and download a ZIP. The browser holds the resulting files in memory until you download and close the dialog or change settings.

## Processing and privacy

[media.js](media.js) schedules the same Web Audio graph for playback and offline rendering. [render.js](render.js) shares the crop, rotation, flip and scale across preview, stills and export. [timing.js](timing.js) maps timeline seconds to positions within each source. [transitions.js](transitions.js) shares layer order, overlap and opacity across preview, snapshots and video export. Video frames are sampled against a single output clock across scene boundaries.

[process.js](process.js) uses Mediabunny and WebCodecs to read and encode video in a worker. Cancelling terminates that worker. The port’s [WebAssembly command line](../web) encodes AAC for MP4, MOV and M4A, combines video with sound and encodes FLAC. WebM and MKV use VP9 with Opus. GIFs use gifenc. Codec support depends on the browser.

Static code, fonts, demo assets and the optional WebAssembly module load from the same origin. Media files, microphone recordings, edits and generated downloads stay local. Audio is decoded into memory, and the full exported file also needs to fit into memory. Short projects work best.

The video demo uses edited footage of the [Dolomites](https://www.pexels.com/video/15708456/), [Moraine Lake](https://www.pexels.com/video/20600550/) and [sunset](https://www.pexels.com/video/17694508/) with synthesized wind. The soundtrack layers an original instrumental generated with OpenAI Sound over wind. See the generated credits for attribution.

## Test

Run `npm test` after building. The tests use Playwright, Chromium with H.264 playback and encoding, ffprobe, ffmpeg and unzip. Set `CHROMIUM_PATH` for a system browser and `SITE_URL` to test a deployment instead of starting Wrangler.

## Deploy

[The workflow](../../.github/workflows/media-site.yml) deploys an assets-only Worker named `silk-media-preview` on workers.dev using the same production environment, API token secret and account ID variable as the docs site. Changes to this folder or its workflow on `site/silk-media` or `main` trigger a build. To deploy an existing build with a local Cloudflare login use `npm run deploy`.

Before announcing the package, check the name, repository links, install command and import example in `page.silk` against [the npm manifest](../npm/package.json). Remove the robots directive in `build.mjs` and the equivalent header in `public/_headers` when ready for indexing.
