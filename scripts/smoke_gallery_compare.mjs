import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const fixtures = [
  { id: 'local-artwork-1', title: 'compare-garden', width: 720, height: 420, color: '#91c7ab' },
  { id: 'local-artwork-2', title: 'compare-evening', width: 960, height: 540, color: '#e8a3c4' },
]

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke_gallery_compare.mjs\n使用已有 Chromium，验证真实本地图片选择、桌面与窄屏双图并排比较、原图尺寸、返回详情和画廊、Escape 与焦点恢复，以及筛选、收藏和导出选择保持不变。')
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
  let startupError
  server.once('error', error => { startupError = error })
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (startupError) throw startupError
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
  if (!server?.pid || server.exitCode !== null || server.signalCode !== null) return
  const exited = new Promise(resolve => server.once('exit', resolve))
  server.kill('SIGTERM')
  await Promise.race([exited, delay(2_000, undefined, { ref: false })])
  if (server.exitCode === null && server.signalCode === null) {
    server.kill('SIGKILL')
    await exited
  }
}

async function expectImageSize(image, fixture) {
  await expect(image).toBeVisible()
  await expect.poll(() => image.evaluate(element => [element.naturalWidth, element.naturalHeight]))
    .toEqual([fixture.width, fixture.height])
}

let browser
let context
let serverProcess

try {
  const port = await unusedPort()
  const appUrl = `http://127.0.0.1:${port}/momos-atelier/`
  serverProcess = spawn(process.execPath, [
    'node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock',
  ], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  let serverOutput = ''
  const captureOutput = chunk => { serverOutput = (serverOutput + chunk).slice(-16_000) }
  serverProcess.stdout.setEncoding('utf8').on('data', captureOutput)
  serverProcess.stderr.setEncoding('utf8').on('data', captureOutput)
  await waitForApp(appUrl, serverProcess, () => serverOutput)

  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] })
  context = await browser.newContext({ viewport: { width: 1440, height: 1080 }, reducedMotion: 'reduce' })
  await context.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await context.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 200, body: '' }))
  const page = await context.newPage()
  const runtimeErrors = []
  const serverErrors = []
  page.on('pageerror', error => runtimeErrors.push(error.stack || error.message))
  page.on('console', message => {
    if (message.type() === 'error') runtimeErrors.push(message.text())
  })
  page.on('response', response => {
    if (response.status() >= 500) serverErrors.push(`${response.status()} ${response.url()}`)
  })

  await page.goto(appUrl, { waitUntil: 'domcontentloaded' })
  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '作品集', exact: true }).click()
  await page.waitForURL(/#\/works(?:\?|$)/)
  const cardFor = id => page.locator(`.wall-item[data-testid="work-card-${id}"]`)
  const savedCard = cardFor('sakura-dream')
  await savedCard.getByTestId('favorite-toggle').click()
  await savedCard.getByTestId('original-work-select').check()
  await savedCard.getByTestId('preview-work-select').check()

  await page.getByTestId('gallery-local-category').selectOption('portrait')
  await page.getByTestId('gallery-local-files').setInputFiles(fixtures.map(fixture => ({
    name: `${fixture.title}.svg`,
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${fixture.width}" height="${fixture.height}"><rect width="100%" height="100%" fill="${fixture.color}"/><circle cx="180" cy="180" r="90" fill="#fff5e0"/></svg>`),
  })))
  for (const fixture of fixtures) {
    await expect(cardFor(fixture.id).locator('.title')).toHaveText(fixture.title)
    await expectImageSize(cardFor(fixture.id).locator('img'), fixture)
  }
  const category = page.getByRole('group', { name: '作品分类' }).getByRole('button', { name: '人物', exact: true })
  await category.click()
  await page.getByTestId('orientation-landscape').click()
  const galleryCards = page.locator('.wall-item')
  const visibleIds = await galleryCards.evaluateAll(elements => elements.map(element => element.dataset.testid))
  const compareOpen = page.getByTestId('gallery-compare-open')
  const compareDialog = page.getByTestId('gallery-comparison')
  const lightbox = page.getByTestId('work-lightbox')
  const compareSelect = id => page.getByTestId(`gallery-compare-select-${id}`)
  const comparePanel = id => compareDialog.getByTestId(`gallery-comparison-work-${id}`)
  const originalOverflow = await page.evaluate(() => document.body.style.overflow)

  async function expectSideBySide() {
    await expect(compareDialog.locator('.comparison-work')).toHaveCount(2)
    const [left, right] = await Promise.all(fixtures.map(fixture => comparePanel(fixture.id).boundingBox()))
    assert.ok(left && right && Math.abs(left.y - right.y) <= 2 && left.x + left.width <= right.x + 1, 'The two artworks must render genuinely side by side')
  }

  async function expectOverflow(value) {
    await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe(value)
  }

  async function expectRetainedState() {
    await expect(category).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId('orientation-landscape')).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => galleryCards.evaluateAll(elements => elements.map(element => element.dataset.testid))).toEqual(visibleIds)
    await expect(savedCard.getByTestId('favorite-toggle')).toHaveAttribute('aria-pressed', 'true')
    await expect(savedCard.getByTestId('original-work-select')).toBeChecked()
    await expect(savedCard.getByTestId('preview-work-select')).toBeChecked()
    await expect(page.getByRole('group', { name: '下载作品原图' })).toContainText('已选 1 幅原图')
    await expect(page.locator('[data-testid="original-work-select"]:checked')).toHaveCount(1)
    await expect(page.locator('[data-testid="preview-work-select"]:checked')).toHaveCount(1)
  }

  await expect(compareOpen).toBeDisabled()
  await compareSelect(fixtures[0].id).check()
  await expect(compareOpen).toBeDisabled()
  await compareSelect(fixtures[1].id).check()
  await expect(compareOpen).toBeEnabled()
  await expect(compareSelect('sakura-dream')).toBeDisabled()
  await compareOpen.click()
  await expect(compareDialog).toBeVisible()
  await expectOverflow('hidden')
  for (const fixture of fixtures) {
    const panel = comparePanel(fixture.id)
    await expect(panel).toContainText(fixture.title)
    await expect(panel).toContainText(`${fixture.width} × ${fixture.height} px`)
    await expectImageSize(panel.locator('img'), fixture)
  }
  await expectSideBySide()
  await page.keyboard.press('Escape')
  await expect(compareDialog).toBeHidden()
  await expect(compareOpen).toBeFocused()
  await expectOverflow(originalOverflow)
  await expectRetainedState()
  await compareOpen.click()

  for (const fixture of fixtures) {
    await compareDialog.getByTestId(`gallery-comparison-detail-${fixture.id}`).click()
    await expect(compareDialog).toBeHidden()
    await expect(lightbox).toBeVisible()
    await expectOverflow('hidden')
    await expect(lightbox.locator('#lightbox-title')).toHaveText(fixture.title)
    await expect(lightbox.getByTestId('work-detail-dimensions')).toHaveText(`${fixture.width} × ${fixture.height} px`)
    await expectImageSize(lightbox.locator('.preview img'), fixture)
    await lightbox.getByTestId('work-close').click()
    await expect(lightbox).toBeHidden()
    await expect(page).toHaveURL(/#\/works$/)
    await expectOverflow(originalOverflow)
    await expectRetainedState()
    for (const selected of fixtures) await expect(compareSelect(selected.id)).toBeChecked()
    await compareOpen.click()
    await expect(compareDialog).toBeVisible()
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await expectSideBySide()
  await expect.poll(async () => {
    const widths = await compareDialog.evaluate(dialog => ({
      viewport: window.innerWidth,
      page: document.documentElement.scrollWidth,
      content: dialog.scrollWidth,
      dialog: dialog.clientWidth,
      left: dialog.getBoundingClientRect().left,
      right: dialog.getBoundingClientRect().right,
    }))
    return widths.page <= widths.viewport + 1 && widths.content <= widths.dialog + 1 && widths.left >= 0 && widths.right <= widths.viewport + 1
  }, { message: 'The 390px comparison must not overflow horizontally' }).toBe(true)
  await compareDialog.getByTestId('gallery-compare-exit').click()
  await expect(compareDialog).toBeHidden()
  await expect(compareOpen).toBeFocused()
  await expectOverflow(originalOverflow)
  await expectRetainedState()
  await page.getByTestId('gallery-compare-clear').click()
  await expect(page.locator('input[data-testid^="gallery-compare-select-"]:checked')).toHaveCount(0)
  await expect(compareOpen).toBeDisabled()
  await expectRetainedState()
  assert.deepEqual(runtimeErrors, [], 'The flow must not produce console.error or pageerror events')
  assert.deepEqual(serverErrors, [], 'The flow must not produce HTTP 5xx responses')
} finally {
  try {
    await context?.close()
  } finally {
    try {
      await browser?.close()
    } finally {
      await stopServer(serverProcess)
    }
  }
}

console.log('Gallery compare smoke passed: real local images, independent two-artwork selection/clear, desktop and 390px side-by-side names/dimensions, both details/gallery, Escape/focus/scroll restoration, retained filters/favorite/exports, and zero browser or HTTP 5xx errors.')
