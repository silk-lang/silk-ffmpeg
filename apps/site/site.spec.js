import { test, expect } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

async function exportFile(page, ext, size) {
  await page.click('#export')
  await page.selectOption('#format', ext)
  if (size) await page.selectOption('#resolution', size)
  const file = await downloadOutput(page, '#single')
  const data = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], {
      encoding: 'utf8',
    }),
  )
  await page.click('#exit-exports')
  return { ...data, file }
}

async function setNumber(page, selector, value) {
  await page.fill(selector, String(value))
  await page.locator(selector).blur()
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.video-scene')).toHaveCount(3, { timeout: 20000 })
})

test('split, duplicate, delete, undo, redo and reorder preserve scene boundaries', async ({ page }) => {
  await page.click('#split')
  await expect(page.locator('.video-scene')).toHaveCount(4)
  await expect(page.locator('#start')).toHaveValue('2.4')
  await page.click('#duplicate')
  await expect(page.locator('.video-scene')).toHaveCount(5)
  await page.click('#delete')
  await expect(page.locator('.video-scene')).toHaveCount(4)
  await page.click('#undo')
  await expect(page.locator('.video-scene')).toHaveCount(5)
  await page.click('#redo')
  await page.locator('.video-scene').nth(1).click()
  await page.click('#right')
  await expect(page.locator('.video-scene span')).toHaveText([
    'dolomites.mp4',
    'lake.mp4',
    'dolomites.mp4',
    'sunset.mp4',
  ])
  const range = await page.locator('.selected .end').boundingBox()
  await page.mouse.move(range.x + 3, range.y + 5)
  await page.mouse.down()
  await page.mouse.move(range.x - 42, range.y + 5, { steps: 4 })
  await page.mouse.up()
  expect(Number(await page.inputValue('#end'))).toBeLessThan(6)
})

test('local uploads, crop, trim and MP4 export only fetch static code and combine both clips in order', async ({
  page,
}) => {
  const sent = []
  page.context().on('request', (r) => {
    if (!r.url().startsWith('http')) return
    const url = new URL(r.url())
    const code = ['/process.js', '/av.wasm'].includes(url.pathname)
    if (
      !code ||
      url.origin !== new URL(page.url()).origin ||
      url.search ||
      r.method() !== 'GET' ||
      r.postData()
    )
      sent.push(r.url())
  })
  await page.setInputFiles(
    '#picker',
    ['lake', 'sunset'].map((name) => ({
      name: 'my-' + name + '.mp4',
      mimeType: 'video/mp4',
      buffer: readFileSync('public/' + name + '.mp4'),
    })),
  )
  await expect(page.locator('.video-scene')).toHaveCount(2, { timeout: 20000 })
  await page.selectOption('#ratio', '1:1')
  await setNumber(page, '#end', 1)
  await page.locator('.video-scene').nth(1).click()
  await setNumber(page, '#end', 1)
  await page.click('#export')
  await page.click('#single')
  await page.getByText('Cancel', { exact: true }).click()
  await page.click('#exit-exports')
  const { streams, format, file } = await exportFile(page, 'mp4', 'tiny')
  expect(Number(format.duration)).toBeCloseTo(2, 1)
  expect(streams.map((s) => s.codec_name)).toEqual(['h264', 'aac'])
  expect(streams[0].width).toBe(640)
  expect(streams[0].height).toBe(640)
  // The first scene is blue and the second is orange.
  const colors = execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-i',
    file,
    '-vf',
    'fps=1,scale=1:1',
    '-pix_fmt',
    'rgb24',
    '-f',
    'rawvideo',
    '-',
  ])
  expect(colors[2]).toBeGreaterThan(colors[0])
  expect(colors[3]).toBeGreaterThan(colors[5])
  expect(sent).toEqual([])
})

const mediaFile = (name) => ({
  name,
  mimeType: name.endsWith('.mp3') ? 'audio/mpeg' : 'video/mp4',
  buffer: readFileSync('public/' + name),
})

test('mix overlapping audio, add video and separate sound without losing mute settings', async ({ page }) => {
  await page.setInputFiles('#picker', [mediaFile('alpine.mp3'), mediaFile('alpine.mp3')])
  await expect(page.locator('.sound-scene')).toHaveCount(2)
  await expect(page.locator('#collapse')).toBeHidden()
  await setNumber(page, '#end', 4)
  await page.locator('.sound-scene').nth(1).click()
  await setNumber(page, '#at', 1)
  await setNumber(page, '#end', 4)
  const { streams, format } = await exportFile(page, 'flac')
  expect(streams.map((s) => s.codec_name)).toEqual(['flac'])
  expect(Number(format.duration)).toBeCloseTo(5, 1)
  await page.setInputFiles('#picker', mediaFile('lake.mp4'))
  await expect(page.locator('.video-scene')).toHaveCount(1)
  await page.click('#collapse')
  await expect(page.locator('#collapse')).toHaveAttribute('aria-label', 'Show video')
  await page.click('#separate')
  await expect(page.locator('.sound-scene')).toHaveCount(3)
  await page.click('#solo')
  await page.click('#solo')
  await page.click('.video-scene')
  await expect(page.locator('#mute')).toHaveAttribute('aria-pressed', 'true')
  await page.click('#collapse')
  await expect(page.locator('#ratio')).toBeVisible()
  for (let i = 0; i < 3; i++) await page.click('#undo')
  await expect(page.locator('.sound-scene')).toHaveCount(2)
})

test('mobile preview, portrait cropping, navigation and playback', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.selectOption('#ratio', '9:16')
  await page.click('#next')
  await expect(page.locator('.video-scene.selected span')).toHaveText('lake.mp4')
  await page.click('#play')
  await expect(page.locator('#play')).toHaveAttribute('title', 'Pause')
  await page.click('#play')
  for (const id of ['#collapse', '#collapse']) {
    await page.click(id)
    await page.waitForSelector('.video-scene')
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
  }
})

test('delete via keyboard or clip menu, restore with undo, reuse sources', async ({ page }) => {
  const clips = page.locator('.video-scene')
  await clips.nth(1).click()
  await page.keyboard.press('Backspace')
  await expect(clips).toHaveCount(2)
  await expect(page.locator('.asset')).toHaveCount(4)
  await page.click('.notice button')
  await expect(clips).toHaveCount(3)
  await clips.nth(1).click({ button: 'right' })
  await page.click('.clip-menu button:last-child')
  await expect(page.locator('.video-scene span')).toHaveText(['dolomites.mp4', 'sunset.mp4'])
  await page.click('[aria-label="Add lake.mp4 to timeline"]')
  await expect(page.locator('.video-scene span')).toHaveText(['dolomites.mp4', 'sunset.mp4', 'lake.mp4'])
  await page.click('.selected .more')
  await page.click('.clip-menu button:last-child')
  await page.keyboard.press('Control+z')
  await expect(clips).toHaveCount(3)
  await page.fill('#start', '2')
  await page.keyboard.press('Backspace')
  await expect(clips).toHaveCount(3)
})

test('waveform samples stay aligned during trim, after release and undo', async ({ page }) => {
  const first = page.locator('.video-scene').first()
  const other = page.locator('.video-scene').nth(1)
  const width = async (el) => (await el.boundingBox()).width
  const samples = () =>
    first
      .locator('canvas')
      .evaluate((c) => Array.from(c.getContext('2d').getImageData(0, 0, 105, c.height).data))
  const before = await samples()
  expect(before.some((x) => x !== 0)).toBe(true)
  const initial = await width(first)
  const neighbor = await width(other)
  const edge = await first.locator('.end').boundingBox()
  await page.mouse.move(edge.x + edge.width / 2, edge.y + 6)
  await page.mouse.down()
  await page.mouse.move(edge.x + edge.width / 2 - 95, edge.y + 6, { steps: 6 })
  await expect(page.locator('.trim-tip')).toBeVisible()
  expect(await samples()).toEqual(before)
  await page.mouse.up()
  expect(await width(first)).toBeCloseTo(initial - 95, 0)
  expect(await samples()).toEqual(before)
  expect(await width(other)).toEqual(neighbor)
  await page.keyboard.press('Control+z')
  expect(await width(first)).toEqual(initial)
  await page.keyboard.press('o')
  expect(Number(await page.inputValue('#end'))).toBeCloseTo(2.4)
  expect(await width(other)).toEqual(neighbor)
  await page.click('#fit-timeline')
  expect(await width(other)).toBeGreaterThan(neighbor)
})

test('crop, cancel, position and restore keep the source and canvas independent', async ({ page }) => {
  await page.click('#crop')
  const area = await page.locator('.crop-box').boundingBox()
  await page.mouse.move(area.x + 30, area.y + 30)
  await page.mouse.down()
  await page.mouse.move(area.x + area.width * 0.7, area.y + area.height * 0.8, { steps: 4 })
  await page.mouse.up()
  expect((await page.locator('.crop-box').boundingBox()).width).toBeLessThan(area.width * 0.8)
  await setNumber(page, '#crop-width', 320)
  await setNumber(page, '#crop-height', 180)
  await page.check('#crop-fit')
  await page.click('#crop-apply')
  await expect(page.locator('#ratio')).toHaveValue('custom')
  await expect(page.locator('#crop')).toHaveAttribute('aria-pressed', 'true')
  await setNumber(page, '#scale-value', 75)
  await setNumber(page, '#x', 16)
  await setNumber(page, '#y', -8)
  await page.click('#crop')
  await expect(page.locator('#crop-width')).toHaveValue('320')
  await expect(page.locator('#crop-height')).toHaveValue('180')
  await page.click('#crop-reset')
  await page.click('#crop-cancel')
  await expect(page.locator('#x')).toHaveValue('16')
  const canvas = await page.locator('#preview').boundingBox()
  const x = canvas.x + canvas.width / 2,
    y = canvas.y + canvas.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + canvas.width / 4, y, { steps: 4 })
  await page.mouse.up()
  expect(Number(await page.inputValue('#x'))).toBeCloseTo(96, 0)
  await page.click('#undo')
  await expect(page.locator('#x')).toHaveValue('16')
  await page.click('#crop')
  await page.click('#crop-reset')
  await page.click('#crop-apply')
  await expect(page.locator('#crop')).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('#ratio')).toHaveValue('custom')
})

test('fades, overlap and custom dimensions survive export', async ({ page }) => {
  await page.click('.sound-scene')
  await page.click('#delete')
  await page.locator('.video-scene').first().click()
  await page.click('#delete')
  await setNumber(page, '#end', 1.5)
  await page.click('#fade-tab')
  await setNumber(page, '#videoIn-value', 0.5)
  await page.locator('.join').click()
  await setNumber(page, '#dissolve-value', 0.5)
  await expect(page.locator('.overlap')).toBeVisible()
  await page.click('#clip-tab')
  await setNumber(page, '#end', 1.5)
  await page.click('#fade-tab')
  await page.fill('#videoOut-value', '0.5')
  await page.click('#audition')
  await expect(page.locator('.needle')).toHaveAttribute('aria-valuemax', '2.5')
  await expect(page.locator('#play')).toHaveAttribute('title', 'Pause')
  await expect(page.locator('#play')).toHaveAttribute('title', 'Play')
  await page.selectOption('#ratio', 'custom')
  await setNumber(page, '#width', 384)
  await setNumber(page, '#height', 216)
  await page.click('button.primary')
  const { streams, format, file } = await exportFile(page, 'mp4')
  expect(Number(format.duration)).toBeCloseTo(2.5, 1)
  expect([streams[0].width, streams[0].height]).toEqual([384, 216])
  const colors = execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-i',
    file,
    '-vf',
    'scale=1:1',
    '-pix_fmt',
    'rgb24',
    '-f',
    'rawvideo',
    '-',
  ])
  const sample = (i) => Array.from(colors.subarray(i * 3, i * 3 + 3))
  expect(Math.max(...sample(0))).toBeLessThan(10)
  expect(Math.max(...sample(74))).toBeLessThan(25)
  const [r, g, b] = sample(24)
  expect(b).toBeGreaterThan(r)
  const [rr, gg, bb] = sample(52)
  expect(rr).toBeGreaterThan(bb)
  const mid = sample(37)
  expect(Math.abs(mid[0] - (r + rr) / 2)).toBeLessThan(20)
  expect(Math.abs(mid[1] - (g + gg) / 2)).toBeLessThan(20)
  expect(Math.abs(mid[2] - (b + bb) / 2)).toBeLessThan(20)
})

test('speed preserves source-based cuts and retimes only the selected scene, including its audio', async ({
  page,
}) => {
  await page.setInputFiles('#picker', {
    name: 'speed.mp4',
    mimeType: 'video/mp4',
    buffer: readFileSync('public/lake.mp4'),
  })
  await expect(page.locator('.video-scene')).toHaveCount(1)
  await setNumber(page, '#end', 4)
  const width = async () => (await page.locator('.video-scene').first().boundingBox()).width
  const original = await width()
  await page.selectOption('#speed-preset', '2')
  await expect(page.locator('#speed')).toHaveValue('2')
  expect(await width()).toBeCloseTo(original / 2, 0)
  await page.click('time')
  await setNumber(page, '#position', 1)
  await page.click('button.primary')
  await page.click('#split')
  await expect(page.locator('#start')).toHaveValue('2')
  await expect(page.locator('#pitch')).toBeChecked()
  await setNumber(page, '#speed', 1.6)
  await expect(page.locator('.needle')).toHaveAttribute('aria-valuemax', '2.25')
  await page.click('#play')
  await expect
    .poll(async () => Number(await page.locator('.needle').getAttribute('aria-valuenow')), { timeout: 20000 })
    .toBeGreaterThan(1.01)
  if ((await page.getAttribute('#play', 'title')) === 'Pause') await page.click('#play')
  const { format, streams, file } = await exportFile(page, 'mp4', 'tiny')
  expect(streams.map((s) => s.codec_name)).toEqual(['h264', 'aac'])
  expect(Number(format.duration)).toBeCloseTo(2.25, 1)
  expect(Number(streams[0].duration)).toBeCloseTo(2.25, 1)
  const audio = execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-i',
    file,
    '-vn',
    '-ac',
    '1',
    '-ar',
    '8000',
    '-f',
    's16le',
    '-',
  ])
  for (const pos of [0.5, 1.8])
    expect(audio.subarray(pos * 16000, pos * 16000 + 1200).some((x) => x > 0)).toBe(true)
})

test('editor-only view preserves edits, playback, zoom and keyboard focus', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.click('#split')
  await page.click('#plus')
  await page.click('#expand')
  await expect(page).toHaveURL(/#editor$/)
  await expect(page.locator('header')).toBeHidden()
  await expect(page.locator('#docs')).toBeHidden()
  await expect(page.locator('.studio')).toHaveCSS('height', '900px')
  await expect(page.locator('#preview')).toBeVisible()
  await expect(page.locator('#theme')).toBeVisible()
  await expect(page.locator('#zoom')).toHaveValue('1.5')
  await expect(page.locator('.needle')).toHaveAttribute('aria-valuenow', '2.4')
  await expect(page.locator('#start')).toHaveValue('2.4')
  await page.click('#crop')
  await page.keyboard.press('Escape')
  await expect(page.locator('#crop-dialog')).toHaveCount(0)
  await expect(page.locator('header')).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(page.locator('header')).toBeVisible()
  await page.click('#undo')
  await expect(page.locator('.video-scene')).toHaveCount(3)
  await page.click('#play')
  await page.keyboard.press('f')
  await expect(page.locator('#play')).toHaveAttribute('title', 'Pause')
  await expect(page.locator('header')).toBeHidden()
  await page.click('#play')
  await page.reload()
  await expect(page.locator('#expand')).toHaveAttribute('aria-pressed', 'true')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.click('#collapse')
  await expect(page.locator('.video-scene')).toHaveCount(3, { timeout: 20000 })
  await expect(page.locator('#expand')).toBeInViewport()
  await expect(page.locator('.timeline')).toBeInViewport()
  await page.click('#expand')
  await expect(page.locator('header')).toBeVisible()
  await expect(page.locator('.video-scene')).toHaveCount(3)
})

test('projects reopen with their media, independent edits and output lists', async ({ page }) => {
  await page.setInputFiles('#picker', [mediaFile('lake.mp4'), mediaFile('alpine.mp3')])
  await expect(page.locator('#projects span')).toHaveText('lake')
  await setNumber(page, '#end', 2)
  await page.click('#collapse')
  await page.click('#export')
  await page.selectOption('#fps', '29.97')
  await page.click('#add-output')
  await page.getByRole('button', { name: /Reels & Stories/ }).click()
  await page.fill('#output-name', 'Vertical')
  await page.click('#exit-exports')
  await page.click('#projects')
  await page.fill('#project-name', 'First cut')
  await page.click('#rename-project')
  await page.click('#new-project')
  await page.fill('#project-name', 'Second cut')
  await page.click('#rename-project')
  await expect(page.locator('.scene')).toHaveCount(0)
  await page.setInputFiles('#picker', mediaFile('sunset.mp4'))
  await expect(page.locator('.scene span')).toHaveText('sunset.mp4')
  await expect(page.locator('.save-state')).toHaveText('Saved locally')
  await page.reload()
  await expect(page.locator('#projects span')).toHaveText('Second cut')
  await expect(page.locator('.scene span')).toHaveText('sunset.mp4')
  await page.click('#projects')
  await page.locator('.open-project').filter({ hasText: 'First cut' }).click()
  await expect(page.locator('.scene span')).toHaveText(['lake.mp4', 'alpine.mp3'])
  await expect(page.locator('#collapse')).toHaveAttribute('aria-label', 'Show video')
  await expect(page.locator('#end')).toHaveValue('2')
  await page.click('#export')
  await expect(page.locator('.out-row b')).toHaveText(['lake', 'Vertical'])
  await page.locator('.out-row').first().click()
  await expect(page.locator('#fps')).toHaveValue('29.97')
  await page.locator('.out-row').last().click()
  await expect(page.locator('#resolution')).toHaveValue('vertical')
  await page.click('#exit-exports')
  await page.click('#projects')
  await page.click('#copy-project')
  await expect(page.locator('#projects span')).toHaveText('First cut copy')
  await page.click('#export')
  await page.click('#remove-output')
  await expect(page.locator('.out-row')).toHaveCount(1)
  await page.click('#exit-exports')
  await page.click('#delete')
  await expect(page.locator('.scene')).toHaveCount(1)
  await page.click('#projects')
  page.once('dialog', (dialog) => dialog.accept())
  await page.click('[aria-label="Delete First cut copy"]')
  await page.click('#projects')
  await expect(page.locator('.open-project')).toHaveCount(3)
  await page.locator('.open-project').filter({ hasText: 'First cut' }).click()
  await expect(page.locator('.scene')).toHaveCount(2)
  await page.click('#export')
  await expect(page.locator('.out-row b')).toHaveText(['lake', 'Vertical'])
})

async function downloadOutput(page, button) {
  await page.click(button)
  await expect(page.locator('#single')).not.toHaveText('Cancel', { timeout: 60000 })
  expect(await page.locator('#export-info').textContent()).toContain('Ready')
  const pending = page.waitForEvent('download')
  await page.click('#exports a.primary')
  return (await pending).path()
}

test('batch export encodes individual sizes, rates and the offset soundtrack locally', async ({ page }) => {
  await page.setInputFiles('#picker', [mediaFile('lake.mp4'), mediaFile('alpine.mp3')])
  await expect(page.locator('.video-scene')).toHaveCount(1)
  await setNumber(page, '#end', 1)
  await page.click('#sound-tab')
  await page.click('#mute')
  await page.click('.sound-scene')
  await setNumber(page, '#at', 0.25)
  await setNumber(page, '#end', 1)
  await page.click('#export')
  await page.fill('#output-name', 'Wide')
  await page.selectOption('#resolution', 'custom')
  await setNumber(page, '#width', 320)
  await expect(page.locator('#height')).toHaveValue('180')
  await page.selectOption('#fps', '24')
  await page.selectOption('#mode', 'bitrate')
  await setNumber(page, '#bitrate', 450)
  await setNumber(page, '#keyframes', 0.5)
  await page.selectOption('#audioRate', '96')
  await page.click('#add-output')
  await page.getByRole('button', { name: /Square post/ }).click()
  await expect(page.locator('#resolution')).toHaveValue('square')
  await expect(page.locator('#framing')).toHaveValue('fill')
  await page.selectOption('#format', 'webm')
  await page.selectOption('#fps', '25')
  await page.uncheck('#include')
  await page.locator('.out-row').first().click()
  await expect(page.locator('#bitrate')).toHaveValue('450')
  const single = await downloadOutput(page, '#single')
  const pcm = execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-i',
    single,
    '-vn',
    '-ac',
    '1',
    '-ar',
    '8000',
    '-f',
    's16le',
    '-',
  ])
  expect(pcm.subarray(0, 2000).some((n) => n)).toBe(false)
  expect(pcm.subarray(10000, 14000).some((n) => n)).toBe(true)
  const file = await downloadOutput(page, '#batch')
  expect(execFileSync('unzip', ['-Z1', file], { encoding: 'utf8' }).trim().split('\n')).toEqual([
    'Wide.mp4',
    'Square post.webm',
  ])
  function probe(name) {
    const input = execFileSync('unzip', ['-p', file, name], { maxBuffer: 10000000 })
    const path = test.info().outputPath(name)
    writeFileSync(path, input)
    return JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', path])).streams
  }
  const wide = probe('Wide.mp4'),
    square = probe('Square post.webm')
  expect(wide.map((s) => s.codec_name)).toEqual(['h264', 'aac'])
  expect(wide[0]).toMatchObject({ width: 320, height: 180, r_frame_rate: '24/1' })
  expect(square.map((s) => s.codec_name)).toEqual(['vp9'])
  expect(square[0]).toMatchObject({ width: 1080, height: 1080, r_frame_rate: '25/1' })
})

test('drag library clips onto the timeline, place them on another track and undo', async ({ page }) => {
  await page.click('#expand')
  await page
    .locator('.asset')
    .nth(1)
    .dragTo(page.locator('.video-scene').first(), { targetPosition: { x: 36, y: 22 } })
  await expect(page.locator('.video-scene span')).toHaveText([
    'lake.mp4',
    'dolomites.mp4',
    'lake.mp4',
    'sunset.mp4',
  ])
  await page.click('#undo')
  await page.click('#add-track')
  const vacant = page.locator('.vacant')
  await expect(vacant).toHaveCount(1)
  const sound = page.locator('.asset').last()
  await sound.dragTo(vacant, { targetPosition: { x: 100, y: 25 } })
  const dropped = page.locator('.sound-scene').last()
  await expect(dropped).toHaveAttribute('data-lane', '1')
  const origin = await page.locator('.lanes').boundingBox()
  expect((await dropped.boundingBox()).x - origin.x).toBeCloseTo(101, -1)
  await setNumber(page, '#end', 2)
  await sound.dragTo(page.locator('.audio-row').last(), { targetPosition: { x: 420, y: 25 } })
  await expect(page.locator('.sound-scene[data-lane="1"]')).toHaveCount(2)
  await setNumber(page, '#end', 1)
  await page.click('#add-track')
  await dropped.dragTo(vacant)
  await expect(dropped).toHaveAttribute('data-lane', '2')
  await page.click('#undo')
  await expect(dropped).toHaveAttribute('data-lane', '1')
  await page.click('#undo')
  await expect(vacant).toHaveCount(0)
  await sound.dragTo(page.locator('#preview'))
  await expect(page.locator('.sound-scene')).toHaveCount(3)
  await expect(page.locator('.drag-asset,.drop-marker')).toHaveCount(0)
})

test('track settings affect every clip in the exported mix and survive reopening', async ({ page }) => {
  await page.setInputFiles('#picker', mediaFile('alpine.mp3'))
  await expect(page.locator('.video-scene')).toHaveCount(0)
  await setNumber(page, '#end', 1)
  await page.click('#duplicate')
  await expect(page.locator('.sound-scene[data-lane="0"]')).toHaveCount(2)
  await page.click('#add-track')
  await page.locator('.asset').dragTo(page.locator('.vacant'), { targetPosition: { x: 1, y: 12 } })
  await expect(page.locator('.sound-scene[data-lane="1"]')).toHaveCount(1)
  await setNumber(page, '#end', 1)
  await page.click('.mixer-row[data-lane="1"] .track-mute')
  await page.locator('.track-settings').first().click()
  await page.fill('#track-name', 'Voice')
  await page.locator('#track-pan').press('End')
  await page.click('#modal button.primary')
  await page.locator('.track-fader').first().press('Home')
  await page.locator('.track-fader').first().press('ArrowRight')
  await page.locator('.track-fader').first().press('End')
  await expect(page.locator('.save-state')).toHaveText('Saved locally')
  await page.reload()
  await expect(page.locator('.track-settings').first()).toHaveText('Voice')
  await expect(page.locator('.track-mute').last()).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.track-fader').first()).toHaveValue('200')
  await page.locator('.track-solo').first().click()
  await expect(page.locator('.track-solo').first()).toHaveAttribute('aria-pressed', 'true')
  await page.locator('.track-solo').first().click()
  await expect(page.locator('.track-mute').last()).toHaveAttribute('aria-pressed', 'true')
  async function peaks() {
    const { file } = await exportFile(page, 'wav')
    const samples = execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-i',
      file,
      '-ar',
      '8000',
      '-f',
      's16le',
      '-',
    ])
    return [0, 1].map((i) => {
      let left = 0,
        right = 0
      for (let j = 8000 * i; j < 8000 * (i + 1); j++) {
        left += Math.abs(samples.readInt16LE(j * 4))
        right += Math.abs(samples.readInt16LE(j * 4 + 2))
      }
      expect(left).toBeLessThan(right * 0.001)
      expect(right).toBeGreaterThan(1000)
      return right
    })
  }
  const loud = await peaks()
  await page
    .locator('.track-fader')
    .first()
    .evaluate((input) => {
      input.value = 50
      input.dispatchEvent(new Event('input'))
      input.dispatchEvent(new Event('change'))
    })
  const quiet = await peaks()
  for (let i = 0; i < 2; i++) expect(quiet[i] / loud[i]).toBeCloseTo(0.25, 2)
  page.once('dialog', (dialog) => dialog.accept())
  await page.locator('.track-settings').first().click()
  await page.click('#remove-track')
  await expect(page.locator('.sound-scene')).toHaveCount(1)
  await page.click('#undo')
  await expect(page.locator('.sound-scene[data-lane="0"]')).toHaveCount(2)
})

test('external drops target the requested track and preserve the existing edit', async ({ page }) => {
  await page.click('#add-track')
  await page.locator('.vacant').evaluate(async (row) => {
    const audio = await (await fetch('/alpine.mp3')).blob()
    const transfer = new DataTransfer()
    transfer.items.add(new File([audio], 'voice.mp3', { type: 'audio/mpeg' }))
    const target = row.getBoundingClientRect()
    for (const type of ['dragover', 'drop'])
      row.dispatchEvent(
        new DragEvent(type, {
          bubbles: true,
          cancelable: true,
          clientX: target.left + target.width / 4,
          clientY: target.top + 20,
          dataTransfer: transfer,
        }),
      )
  })
  await expect(page.locator('.sound-scene[data-lane="1"] span')).toHaveText('voice.mp3', { timeout: 20000 })
  expect(Number(await page.inputValue('#at'))).toBeCloseTo(4.5, 1)
  await expect(page.locator('.video-scene')).toHaveCount(3)
  await expect(page.locator('#clip-lane')).toHaveValue('1')
  await page.selectOption('#clip-lane', '2')
  await expect(page.locator('.sound-scene.selected')).toHaveAttribute('data-lane', '2')
  await page.click('#undo')
  await expect(page.locator('.sound-scene.selected')).toHaveAttribute('data-lane', '1')
  await expect(page.locator('.save-state')).toHaveText('Saved locally')
  await page.reload()
  await expect(page.locator('.sound-scene[data-lane="1"] span')).toHaveText('voice.mp3', { timeout: 20000 })
})
