import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 25000,
  expect: { timeout: 5000 },
  use: {
    baseURL: 'http://127.0.0.1:18128',
    browserName: 'chromium',
    launchOptions: process.env.CHROMIUM_PATH
      ? { executablePath: process.env.CHROMIUM_PATH, args: ['--disable-gpu'] }
      : {},
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'tablet', use: { hasTouch: true, viewport: { width: 820, height: 1080 } } },
    { name: 'phone', use: { hasTouch: true, viewport: { width: 390, height: 844 } } },
  ],
})
