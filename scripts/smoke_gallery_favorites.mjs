import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const appPath = '/momos-atelier/'

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke_gallery_favorites.mjs\n启动本地 Vite，验证作品集与详情的收藏切换、持久保存、打开作品、移除和清空收藏，以及浏览器无错误响应。')
  process.exit(0)
}

async function unusedPort() {
  const probe = createServer()
  await new Promise((resolve, reject) => {
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', resolve)
  })
  const { port } = probe.address()
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()))
  return port
}

function startApp(port) {
  const server = spawn(process.execPath, [
    'node_modules/vite/bin/vite.js',
    '--host', '127.0.0.1',
    '--port', String(port),
    '--strictPort',
    '--bypass-lock',
  ], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  const captureOutput = chunk => { output = (output + chunk).slice(-16_000) }
  server.stdout.setEncoding('utf8').on('data', captureOutput)
  server.stderr.setEncoding('utf8').on('data', captureOutput)
  return { server, getOutput: () => output }
}

async function waitForApp(url, server, getOutput) {
  let startupError
  server.once('error', error => { startupError = error })
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (startupError) throw new Error(`Unable to start Vite.\n${startupError.message}`)
    if (server.exitCode !== null || server.signalCode !== null) {
      throw new Error(`Vite exited before starting.\n${getOutput()}`)
    }
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(2_000) })).ok) return
    } catch {}
    await delay(200)
  }
  throw new Error(`Vite did not become reachable at ${url}.\n${getOutput()}`)
}

async function stopServer(server) {
  if (!server || server.exitCode !== null || server.signalCode !== null) return
  const exited = new Promise(resolve => server.once('exit', resolve))
  server.kill('SIGTERM')
  const stopped = await Promise.race([exited.then(() => true), delay(2_000).then(() => false)])
  if (!stopped) {
    server.kill('SIGKILL')
    await exited
  }
}

let browser
let context
let serverProcess

try {
  const port = await unusedPort()
  const appUrl = `http://127.0.0.1:${port}${appPath}`
  const app = startApp(port)
  serverProcess = app.server
  await waitForApp(appUrl, app.server, app.getOutput)

  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  })
  context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  await context.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await context.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 200, body: '' }))
  const page = await context.newPage()
  const browserErrors = []
  const serverErrors = []
  page.on('pageerror', error => browserErrors.push(error.stack || error.message))
  page.on('console', message => {
    if (message.type() === 'error') browserErrors.push(message.text())
  })
  page.on('response', response => {
    if (response.status() >= 500) serverErrors.push(`${response.status()} ${response.url()}`)
  })

  await page.goto(appUrl, { waitUntil: 'domcontentloaded' })
  const navigation = page.getByRole('navigation', { name: '主导航' })
  await navigation.getByRole('link', { name: '作品集', exact: true }).click()
  await page.waitForURL(/#\/works(?:\?|$)/)

  const firstCard = page.locator('.wall-item').first()
  await expect(firstCard).toBeVisible()
  const workCard = firstCard.locator('[data-testid^="work-card-"]')
  const workCardTestId = await workCard.getAttribute('data-testid')
  assert.ok(workCardTestId?.startsWith('work-card-'), 'The first gallery card exposes its artwork ID')
  const workId = workCardTestId.slice('work-card-'.length)
  const lightbox = page.getByTestId('work-lightbox')

  await firstCard.getByTestId('favorite-toggle').click()
  await expect(firstCard.getByTestId('favorite-toggle')).toHaveAttribute('aria-pressed', 'true')
  await workCard.click()
  await expect(lightbox).toBeVisible()
  await lightbox.getByTestId('favorite-toggle').click()
  await expect(lightbox.getByTestId('favorite-toggle')).toHaveAttribute('aria-pressed', 'false')
  await lightbox.getByTestId('work-close').click()
  await expect(lightbox).toBeHidden()

  await navigation.getByRole('link', { name: '收藏夹', exact: true }).click()
  const favoritesView = page.getByTestId('favorites-view')
  const favoriteOpenItems = page.locator('[data-testid^="favorite-open-"]')
  await expect(favoritesView).toBeVisible()
  await expect(favoriteOpenItems).toHaveCount(0)

  await navigation.getByRole('link', { name: '作品集', exact: true }).click()
  await page.waitForURL(/#\/works(?:\?|$)/)
  const currentFirstCard = page.locator('.wall-item').first()
  await currentFirstCard.getByTestId(`work-card-${workId}`).click()
  await expect(lightbox).toBeVisible()
  await lightbox.getByTestId('favorite-toggle').click()
  await expect(lightbox.getByTestId('favorite-toggle')).toHaveAttribute('aria-pressed', 'true')
  await lightbox.getByTestId('work-close').click()
  await expect(lightbox).toBeHidden()

  await page.reload({ waitUntil: 'domcontentloaded' })
  await navigation.getByRole('link', { name: '收藏夹', exact: true }).click()
  await expect(favoritesView).toBeVisible()
  await expect(favoriteOpenItems).toHaveCount(1)
  const favoriteOpen = page.getByTestId(`favorite-open-${workId}`)
  await expect(favoriteOpen).toBeVisible()
  const favoriteRemove = page.getByTestId(`favorite-remove-${workId}`)
  await expect(favoriteRemove).toBeVisible()

  await favoriteOpen.click()
  await expect(lightbox).toBeVisible()
  await expect(lightbox.getByTestId('favorite-toggle')).toHaveAttribute('aria-pressed', 'true')
  await lightbox.getByTestId('work-close').click()
  await navigation.getByRole('link', { name: '收藏夹', exact: true }).click()
  await expect(favoritesView).toBeVisible()
  await page.getByTestId(`favorite-remove-${workId}`).click()
  await expect(favoriteOpenItems).toHaveCount(0)

  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(favoritesView).toBeVisible()
  await expect(favoriteOpenItems).toHaveCount(0)

  await navigation.getByRole('link', { name: '作品集', exact: true }).click()
  await page.waitForURL(/#\/works(?:\?|$)/)
  for (const index of [0, 1]) {
    const favoriteToggle = page.locator('.wall-item').nth(index).getByTestId('favorite-toggle')
    await favoriteToggle.click()
    await expect(favoriteToggle).toHaveAttribute('aria-pressed', 'true')
  }
  await navigation.getByRole('link', { name: '收藏夹', exact: true }).click()
  await expect(favoritesView).toBeVisible()
  await expect(favoriteOpenItems).toHaveCount(2)
  const clearFavorites = page.getByTestId('favorites-clear')
  await expect(clearFavorites).toBeEnabled()
  await clearFavorites.click()
  await expect(favoriteOpenItems).toHaveCount(0)
  await expect(clearFavorites).toBeDisabled()

  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(favoritesView).toBeVisible()
  await expect(favoriteOpenItems).toHaveCount(0)
  await expect(clearFavorites).toBeDisabled()

  assert.deepEqual(browserErrors, [], 'The flow should not produce console errors or pageerrors')
  assert.deepEqual(serverErrors, [], 'The flow should not produce HTTP 5xx responses')
  await context.close()
  console.log('Gallery favorites smoke passed: gallery/detail toggles, persistence, favorite opening, removal, clearing, and clean browser responses verified.')
} finally {
  await context?.close()
  await browser?.close()
  await stopServer(serverProcess)
}
