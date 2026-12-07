import { defineConfig, devices } from '@playwright/test'

// Requires the real PHP API and Vite already running; no mock server/routes.
export default defineConfig({
  testDir: './tests/real',
  outputDir: './.cache/real-api-test-results',
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: 'list',
  use: {
    ...devices['Pixel 7'],
    defaultBrowserType: 'chromium',
    baseURL: process.env.REAL_API_BASE_URL || 'http://127.0.0.1:5173',
    channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge',
    serviceWorkers: 'block',
    // Do not capture login payloads in traces or video.
    trace: 'off',
    video: 'off',
  },
})
