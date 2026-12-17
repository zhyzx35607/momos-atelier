import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const appPath = '/momos-atelier/'

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('Usage: node scripts/smoke_gallery_keyboard_browse.mjs\nLaunches the local app in Chromium and checks gallery entry, keyboard browsing, and return.')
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

async function waitForApp(url, server, getOutput) {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (server.exitCode !== null || server.signalCode !== null) {
      throw new Error(`Vite exited before starting.\n${getOutput()}`)
    }
    try {
      if ((await fetch(url)).ok) return
    } catch {}
    await delay(200)
  }
  throw new Error(`Vite did not become reachable at ${url}.\n${getOutput()}`)
}

async function stopServer(server) {
  if (!server || server.exitCode !== null || server.signalCode !== null) return
  const exited = new Promise(resolve => server.once('exit', resolve))
  server.kill('SIGTERM')
  await Promise.race([exited, delay(2_000)])
  if (server.exitCode === null && server.signalCode === null) {
    server.kill('SIGKILL')
    await exited
  }
}

let browser
let serverProcess

try {
  const port = await unusedPort()
  const appUrl = `http://127.0.0.1:${port}${appPath}`
  serverProcess = spawn(process.execPath, [
    'node_modules/vite/bin/vite.js',
    '--host', '127.0.0.1',
    '--port', String(port),
    '--strictPort',
    '--bypass-lock',
  ], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  let serverOutput = ''
  serverProcess.stdout.setEncoding('utf8').on('data', chunk => { serverOutput += chunk })
  serverProcess.stderr.setEncoding('utf8').on('data', chunk => { serverOutput += chunk })
  await waitForApp(appUrl, serverProcess, () => serverOutput)

  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  })
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const page = await context.newPage()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await page.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 200, body: '' }))
  const runtimeErrors = []
  const serverErrors = []
  page.on('pageerror', error => runtimeErrors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error') runtimeErrors.push(message.text())
  })
  page.on('response', response => {
    if (response.status() >= 500) serverErrors.push(`${response.status()} ${response.url()}`)
  })
  await page.goto(appUrl, { waitUntil: 'domcontentloaded' })

  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '作品集', exact: true }).click()
  await page.waitForURL(/#\/works(?:\?|$)/)
  await expect(page.getByRole('heading', { name: '作品集' })).toBeVisible()
  await expect(page.locator('.wall-item')).toHaveCount(16)

  await page.locator('.wall-item').first().getByRole('button', { name: /打开作品详情/ }).click()
  const lightbox = page.getByTestId('work-lightbox')
  const title = lightbox.locator('#lightbox-title')
  await expect(lightbox).toBeVisible()
  const bounds = await lightbox.boundingBox()
  assert.deepEqual(
    { x: bounds.x, y: bounds.y, width: Math.round(bounds.width), height: Math.round(bounds.height) },
    { x: 0, y: 0, ...page.viewportSize() },
    'The artwork preview should fill the browser viewport',
  )
  await expect(title).toHaveText('樱花梦境')
  const position = lightbox.getByTestId('work-position')
  const previous = lightbox.getByTestId('work-previous')
  const next = lightbox.getByTestId('work-next')
  await expect(position).toContainText('1 / 16')
  await expect(previous).toBeDisabled()

  await page.keyboard.press('ArrowLeft')
  await expect(title).toHaveText('樱花梦境')

  await page.keyboard.press('ArrowRight')
  await expect(title).toHaveText('云端下午茶')
  await expect(position).toContainText('2 / 16')
  await page.keyboard.press('ArrowLeft')
  await expect(title).toHaveText('樱花梦境')

  for (let index = 1; index < 16; index += 1) {
    await page.keyboard.press('ArrowRight')
  }
  await expect(position).toContainText('16 / 16')
  await expect(next).toBeDisabled()
  await page.keyboard.press('ArrowRight')
  await expect(position).toContainText('16 / 16')

  await lightbox.getByTestId('work-close').click()
  await expect(lightbox).toBeHidden()
  await expect(page).toHaveURL(/#\/works$/)
  await expect(page.locator('.wall-item').first()).toBeVisible()
  assert.equal(new URL(page.url()).hash, '#/works', 'Closing the preview returns to the gallery without a selected work')
  assert.deepEqual(runtimeErrors, [], 'The gallery flow should not produce browser errors')
  assert.deepEqual(serverErrors, [], 'The gallery flow should not produce HTTP 5xx responses')

  await context.close()
  console.log('Gallery keyboard browse smoke passed: fullscreen entry, arrow navigation, end boundaries, return, and clean browser responses verified.')
} finally {
  await browser?.close()
  await stopServer(serverProcess)
}
