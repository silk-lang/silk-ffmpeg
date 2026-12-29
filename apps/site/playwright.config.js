import { defineConfig } from '@playwright/test'

const baseURL = process.env.SITE_URL || 'http://127.0.0.1:4173'
export default defineConfig({
  testMatch: 'site.spec.js',
  timeout: 90000,
  workers: 1,
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: process.env.SITE_URL
    ? undefined
    : {
        command: 'npm run dev',
        url: baseURL,
        reuseExistingServer: true,
      },
})
