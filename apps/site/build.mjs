import { execFileSync } from 'node:child_process'
import { cpSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { build } from 'esbuild'
import { ribbon } from './ribbon.mjs'

const modules = process.env.SILK_MODULES || '../../../silk-modules'
const run = (args, cwd = '.') => execFileSync('silk', args, { cwd, stdio: 'inherit' })
mkdirSync('out', { recursive: true })
run(['--root', modules, 'page.silk', '-o', 'out/render'])
const html = execFileSync('out/render', { encoding: 'utf8' })
rmSync('out/dist', { recursive: true, force: true })
cpSync('public', 'out/dist', { recursive: true })
const dist = (name) => 'out/dist/' + name
writeFileSync(
  dist('index.html'),
  html.replace(
    '</head>',
    `<link rel="icon" href="/mark.svg">
<link rel="stylesheet" href="/timeline.css">
<link rel="stylesheet" href="/crop.css">
<link rel="stylesheet" href="/editor.css">
<link rel="stylesheet" href="/workspace.css">
<meta name="robots" content="noindex,nofollow">
<script type="module" src="/site.js"></script></head>`,
  ),
)
writeFileSync(dist('ribbon.svg'), ribbon())
cpSync('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', dist('inter.woff2'))
cpSync(
  'node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2',
  dist('mono.woff2'),
)
const credits = [
  'Dolomites footage by Zlatin Georgiev, edited for this demo. Wind sound synthesized locally.',
  'Moraine Lake by Joshua Woroniecki (https://www.pexels.com/video/20600550/) and Sunset by Rhys Abel (https://www.pexels.com/video/17694508/). Edited excerpts with synthesized wind. Alpine instrumental generated with OpenAI Sound.',
  'https://www.pexels.com/video/15708456/ — https://www.pexels.com/license/',
  'Mediabunny source: https://www.npmjs.com/package/mediabunny/v/1.66.8',
  'client-zip\n' + readFileSync('node_modules/client-zip/LICENSE.txt', 'utf8'),
  'gifenc\n' + readFileSync('node_modules/gifenc/LICENSE.md', 'utf8'),
  ...['mediabunny', 'lucide', '@fontsource-variable/inter', '@fontsource/ibm-plex-mono'].map(
    (name) => name + '\n' + readFileSync('node_modules/' + name + '/LICENSE', 'utf8'),
  ),
]
run(['build', '-j', '2'], '../web')
cpSync('../web/out/av.wasm', dist('av.wasm'))
const commit =
  process.env.GITHUB_SHA || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
credits.push(
  'WebAssembly source: https://github.com/silk-lang/silk-ffmpeg/tree/' + commit,
  ...['NOTICE', 'COPYING.LGPLv2.1'].map((path) => readFileSync('../../' + path, 'utf8')),
)
writeFileSync(dist('credits.txt'), credits.join('\n\n'))
await build({
  entryPoints: ['site.js', 'process.js'],
  outdir: 'out/dist',
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
})
