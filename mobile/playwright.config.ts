import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  testIgnore: '**/real/**',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  projects: [{
    name: 'mobile-chromium',
    use: {
      ...devices['Pixel 7'],
      defaultBrowserType: 'chromium',
      ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
    },
  }],
  webServer: [
    { command: 'node tests/support/api-server.mjs', url: 'http://127.0.0.1:18080/api/saude' },
    {
      command: 'npm run preview -- --host 127.0.0.1',
      url: 'http://127.0.0.1:4173/mobile/',
      env: { API_PROXY_TARGET: 'http://127.0.0.1:18080' },
    },
  ],
})
