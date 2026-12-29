import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

async function exportFile(page) {
  await page.locator('button.primary').click()
  await page.locator('a.primary, #status.error').waitFor()
  expect(await page.locator('#status').textContent()).toBe('')
  const pending = page.waitForEvent('download')
  await page.locator('a.primary').click()
  const file = await (await pending).path()
  return JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], {
      encoding: 'utf8',
    }),
  )
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.locator('button.primary:enabled').waitFor()
})

test('the sample clip exports a smaller, still playable video and preserves audio', async ({ page }) => {
  await page.locator('[data-tool="Compress"]').click()
  const { streams, format } = await exportFile(page)
  expect(Number(format.size)).toBeLessThan(readFileSync('public/dolomites.mp4').length)
  expect(streams.map((s) => s.codec_type)).toEqual(['video', 'audio'])
})

test('extracts FLAC through the Silk WebAssembly module', async ({ page }) => {
  await page.locator('[data-tool="Audio"]').click()
  await page.selectOption('#format', 'flac')
  const { streams } = await exportFile(page)
  expect(streams.map((s) => s.codec_name)).toEqual(['flac'])
})

test('loading a local file, cancelling and cropping make no further network requests', async ({ page }) => {
  const requests = []
  page.context().on('request', (r) => {
    if (r.url().startsWith('http') && new URL(r.url()).pathname !== '/process.js') requests.push(r.url())
  })
  await page.setInputFiles('#picker', {
    name: 'local clip.mp4',
    mimeType: 'video/mp4',
    buffer: readFileSync('public/dolomites.mp4'),
  })
  await expect(page.locator('.info strong')).toHaveText('local clip.mp4')
  await page.locator('button.primary').click()
  await page.getByText('Cancel', { exact: true }).click()
  await page.locator('[data-tool="Crop"]').click()
  await expect(page.locator('#mask')).toBeVisible()
  const { streams } = await exportFile(page)
  expect(streams[0].width).toBe(720)
  expect(streams[0].height).toBe(720)
  expect(requests).toEqual([])
})

test('all tools fit narrow screens and invalid cuts display a useful message', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  for (const button of await page.locator('[data-tool]').all()) {
    if (!(await button.isVisible())) await page.click('#more')
    await button.click()
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
  }
  await page.locator('[data-tool="Trim"]').click()
  await page.fill('#start', '4')
  await page.fill('#end', '2')
  await page.locator('button.primary').click()
  await expect(page.locator('#status')).toContainText('End time must be after start time')
})
