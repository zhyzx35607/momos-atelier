import { defineConfig, devices } from '@playwright/test'

if (process.platform === 'linux') process.env.TMPDIR = '/tmp'

const chromium = {
  ...devices['Desktop Chrome'],
  launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] },
}
const artworkRevisionSmoke = process.env.ARTWORK_REVISION_SMOKE === '1'
const testPort = Number(process.env.PLAYWRIGHT_TEST_PORT || (artworkRevisionSmoke ? 4189 : 4190))
const baseURL = `http://127.0.0.1:${testPort}/momos-atelier/`
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  fullyParallel: true,
  workers: 2,
  reporter: 'list',
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop-chromium', use: { ...chromium } },
    { name: 'mobile-chromium', use: { ...devices['iPhone 13'], browserName: 'chromium', launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] } } },
  ],
  webServer: {
    command: `npm run dev -- --host 127.0.0.1 --port ${testPort} --strictPort --bypass-lock`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
