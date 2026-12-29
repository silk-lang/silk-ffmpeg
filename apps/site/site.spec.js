import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

async function exportFile(page, ext, size) {
  await page.click('#export')
  await page.selectOption('#format', ext)
  if (size) await page.selectOption('#resolution', size)
  await page.click('button.primary')
  await page.locator('a.primary, button.primary:has-text("Export")').waitFor()
  expect(await page.locator('#status').textContent()).toContain('Ready')
  const pending = page.waitForEvent('download')
  await page.locator('a.primary').click()
  const file = await (await pending).path()
  const data = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], {
      encoding: 'utf8',
    }),
  )
  await page.click('#close')
  return { ...data, file }
}

async function setNumber(page, selector, value) {
  await page.fill(selector, String(value))
  await page.locator(selector).blur()
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.scene')).toHaveCount(3, { timeout: 20000 })
})

test('split, duplicate, delete, undo, redo and reorder preserve scene boundaries', async ({ page }) => {
  await page.click('#split')
  await expect(page.locator('.scene')).toHaveCount(4)
  await expect(page.locator('#start')).toHaveValue('2.4')
  await page.click('#duplicate')
  await expect(page.locator('.scene')).toHaveCount(5)
  await page.click('#delete')
  await expect(page.locator('.scene')).toHaveCount(4)
  await page.click('#undo')
  await expect(page.locator('.scene')).toHaveCount(5)
  await page.click('#redo')
  await page.locator('.scene').nth(1).click()
  await page.click('#right')
  await expect(page.locator('.scene span')).toHaveText([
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
  await expect(page.locator('.scene')).toHaveCount(2, { timeout: 20000 })
  await page.selectOption('#ratio', '1:1')
  await setNumber(page, '#end', 1)
  await page.locator('.scene').nth(1).click()
  await setNumber(page, '#end', 1)
  await page.click('#export')
  await page.click('button.primary')
  await page.getByText('Cancel', { exact: true }).click()
  await page.click('#close')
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

test('mix overlapping tracks and carry a rendered copy into the video timeline', async ({ page }) => {
  await page.click('#audio')
  await expect(page.locator('.scene')).toHaveCount(2, { timeout: 15000 })
  await page.click('#solo')
  await page.click('#solo')
  await setNumber(page, '#end', 4)
  await page.locator('.scene').nth(1).click()
  await setNumber(page, '#at', 1)
  await setNumber(page, '#end', 4)
  const { streams, format } = await exportFile(page, 'flac')
  expect(streams.map((s) => s.codec_name)).toEqual(['flac'])
  expect(Number(format.duration)).toBeCloseTo(5, 1)
  await page.click('#mix')
  await expect(page.locator('.backing')).toBeVisible()
  await page.click('#remove-bed')
  await expect(page.locator('.backing')).toHaveCount(0)
  await page.click('#undo')
  await expect(page.locator('.backing')).toBeVisible()
})

test('mobile preview, portrait cropping, navigation and playback', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.selectOption('#ratio', '9:16')
  await page.click('#next')
  await expect(page.locator('.scene.selected span')).toHaveText('lake.mp4')
  await page.click('#play')
  await expect(page.locator('#play')).toHaveAttribute('title', 'Pause')
  await page.click('#play')
  for (const id of ['#video', '#audio']) {
    await page.click(id)
    await page.waitForSelector('.scene')
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
  }
})
