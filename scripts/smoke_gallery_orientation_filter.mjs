import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const appPath = '/momos-atelier/'
const categories = [
  { key: 'all', label: '全部' },
  { key: 'portrait', label: '人物' },
  { key: 'scene', label: '场景' },
  { key: 'fantasy', label: '幻想' },
  { key: 'animal', label: '动物' },
  { key: 'daily', label: '日常' },
]
const orientations = [
  { key: 'all', label: '全部方向' },
  { key: 'landscape', label: '横向' },
  { key: 'portrait', label: '纵向' },
  { key: 'square', label: '方形' },
]

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke_gallery_orientation_filter.mjs\n使用 Chromium 验证真实作品集导航、本地图片尺寸、方向与分类组合筛选、空状态恢复、详情浏览，以及 390px 窄屏无横向溢出。')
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

async function createFixtures(page, directory) {
  const fixtures = [
    { title: 'orientation-landscape', extension: 'svg', width: 720, height: 420, orientation: 'landscape', category: 'portrait', categoryLabel: '人物', color: '#91c7ab' },
    { title: 'orientation-portrait', extension: 'png', width: 420, height: 720, orientation: 'portrait', category: 'daily', categoryLabel: '日常', color: '#e8a3c4' },
    { title: 'orientation-square', extension: 'svg', width: 520, height: 520, orientation: 'square', category: 'scene', categoryLabel: '场景', color: '#a8d8ea' },
  ]
  for (const fixture of fixtures) {
    fixture.path = join(directory, `${fixture.title}.${fixture.extension}`)
    if (fixture.extension === 'svg') {
      await writeFile(fixture.path, `<svg xmlns="http://www.w3.org/2000/svg" width="${fixture.width}" height="${fixture.height}" viewBox="0 0 ${fixture.width} ${fixture.height}"><rect width="100%" height="100%" fill="${fixture.color}"/><circle cx="${fixture.width / 2}" cy="${fixture.height / 2}" r="90" fill="#fff5e0"/><path d="M40 40H180V160H40Z" fill="#686d96"/></svg>`)
    } else {
      const encoded = await page.evaluate(({ width, height, color }) => {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const drawing = canvas.getContext('2d')
        drawing.fillStyle = color
        drawing.fillRect(0, 0, width, height)
        drawing.fillStyle = '#fff5e0'
        drawing.beginPath()
        drawing.arc(width / 2, height / 2, 90, 0, Math.PI * 2)
        drawing.fill()
        return canvas.toDataURL('image/png').split(',')[1]
      }, fixture)
      await writeFile(fixture.path, Buffer.from(encoded, 'base64'))
    }
  }
  return fixtures
}

async function expectNaturalSize(image, work) {
  await expect(image).toBeVisible()
  await expect.poll(() => image.evaluate(element => ({
    complete: element.complete,
    width: element.naturalWidth,
    height: element.naturalHeight,
  }))).toEqual({ complete: true, width: work.width, height: work.height })
}

let browser
let context
let serverProcess
let fixtureDirectory

try {
  fixtureDirectory = await mkdtemp(join(tmpdir(), 'gallery-orientation-filter-'))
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
  const captureOutput = chunk => { serverOutput = (serverOutput + chunk).slice(-16_000) }
  serverProcess.stdout.setEncoding('utf8').on('data', captureOutput)
  serverProcess.stderr.setEncoding('utf8').on('data', captureOutput)
  await waitForApp(appUrl, serverProcess, () => serverOutput)

  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  })
  context = await browser.newContext({ viewport: { width: 1440, height: 960 }, reducedMotion: 'reduce' })
  await context.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await context.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 200, body: '' }))
  const page = await context.newPage()
  const runtimeErrors = []
  const serverErrors = []
  page.on('pageerror', error => runtimeErrors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error') runtimeErrors.push(message.text())
  })
  page.on('response', response => {
    if (response.status() >= 500) serverErrors.push(`${response.status()} ${response.url()}`)
  })
  const fixtures = await createFixtures(page, fixtureDirectory)
  await page.goto(appUrl, { waitUntil: 'domcontentloaded' })
  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '作品集', exact: true }).click()
  await page.waitForURL(/#\/works(?:\?|$)/)
  await expect(page.getByRole('heading', { name: '作品集', exact: true })).toBeVisible()

  const cards = page.locator('.wall-item')
  const categoryGroup = page.getByRole('group', { name: '作品分类', exact: true })
  const orientationGroup = page.getByRole('group', { name: '作品方向', exact: true })
  const emptyState = page.getByTestId('gallery-empty-state')
  const lightbox = page.getByTestId('work-lightbox')
  const dimensionsText = work => `原图尺寸：${work.width} × ${work.height} px`
  const cardFor = work => cards.filter({ has: page.locator('.caption .title').filter({ hasText: new RegExp(`^${work.title}$`) }) })
  const expectedFor = (records, category, orientation) => records.filter(work =>
    (category.key === 'all' || work.categoryLabel === category.label)
    && (orientation.key === 'all' || work.orientation === orientation.key))

  async function chooseFilter(group, label) {
    const button = group.getByRole('button', { name: label, exact: true })
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(group.locator('button[aria-pressed="true"]')).toHaveCount(1)
  }

  async function expectCards(expected) {
    await expect(cards).toHaveCount(expected.length)
    await expect(cards.locator('.caption .title')).toHaveText(expected.map(work => work.title))
    if (expected.length) {
      await expect(emptyState).toBeHidden()
    } else {
      await expect(emptyState).toBeVisible()
      await expect(emptyState).toContainText('没有符合当前分类和方向的作品')
      await expect(emptyState.getByRole('button', { name: '重置筛选', exact: true })).toBeVisible()
    }
  }

  async function expectDetail(work, index, total) {
    await expect(lightbox).toBeVisible()
    await expect(lightbox.locator('#lightbox-title')).toHaveText(work.title)
    await expect(lightbox).toContainText('原图尺寸')
    await expect(lightbox.getByTestId('work-detail-dimensions')).toHaveText(`${work.width} × ${work.height} px`)
    await expect(lightbox.getByTestId('work-position')).toContainText(`${index + 1} / ${total}`)
    await expect(lightbox.getByTestId('work-previous')).toHaveJSProperty('disabled', index === 0)
    await expect(lightbox.getByTestId('work-next')).toHaveJSProperty('disabled', index === total - 1)
    if (work.path) {
      await expectNaturalSize(lightbox.locator('.preview img').first(), work)
    } else {
      const size = await lightbox.locator('.preview svg.work-art').first().evaluate(element => ({
        width: element.viewBox.baseVal.width,
        height: element.viewBox.baseVal.height,
      }))
      assert.deepEqual(size, { width: work.width, height: work.height })
    }
  }

  await expect(cards).toHaveCount(16)
  await expect(cards.locator('.work-dimensions')).toHaveText(Array(16).fill('原图尺寸：300 × 240 px'))
  const originals = await cards.evaluateAll(elements => elements.map(element => {
    const artwork = element.querySelector('svg.work-art')
    return {
      id: element.getAttribute('data-testid').replace('work-card-', ''),
      title: element.querySelector('.caption .title').textContent.trim(),
      categoryLabel: element.querySelector('.tags .chip:last-child').textContent.trim(),
      width: artwork.viewBox.baseVal.width,
      height: artwork.viewBox.baseVal.height,
      orientation: 'landscape',
    }
  }))
  assert.equal(new Set(originals.map(work => work.id)).size, 16)
  for (const work of originals) {
    assert.equal(work.width, 300, 'Original artwork widths must remain unchanged')
    assert.equal(work.height, 240, 'Original artwork heights must remain unchanged')
    assert.ok(categories.some(category => category.key !== 'all' && category.label === work.categoryLabel))
  }
  await cardFor(originals[0]).locator('button.polaroid').click()
  await expectDetail(originals[0], 0, originals.length)
  await lightbox.getByTestId('work-close').click()
  await expect(lightbox).toBeHidden()

  for (const orientation of orientations.slice(1)) {
    await chooseFilter(orientationGroup, orientation.label)
    await expectCards(expectedFor(originals, categories[0], orientation))
  }
  await emptyState.getByRole('button', { name: '重置筛选', exact: true }).click()
  await expect(orientationGroup.getByRole('button', { name: '全部方向', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expectCards(originals)

  for (const [index, fixture] of fixtures.entries()) {
    await page.getByTestId('gallery-local-category').selectOption(fixture.category)
    await page.getByTestId('gallery-local-files').setInputFiles(fixture.path)
    await expect(cards).toHaveCount(originals.length + index + 1)
    await expect(page.getByTestId('gallery-local-files')).toBeEnabled()
    await expect(page.locator('.local-artwork-import [role="alert"]')).toHaveCount(0)
    const card = cardFor(fixture)
    await expect(card).toHaveCount(1)
    await expect(card.locator('.work-dimensions')).toHaveText(dimensionsText(fixture))
    await expect(card.locator('.tags .chip').last()).toHaveText(fixture.categoryLabel)
    await expectNaturalSize(card.locator('img'), fixture)
    fixture.id = (await card.getAttribute('data-testid')).replace('work-card-', '')
  }

  const records = [...originals, ...fixtures]
  for (const category of categories) {
    await chooseFilter(categoryGroup, category.label)
    for (const orientation of orientations) {
      await chooseFilter(orientationGroup, orientation.label)
      await expectCards(expectedFor(records, category, orientation))
    }
  }

  for (const fixture of fixtures) {
    const category = categories.find(item => item.key === fixture.category)
    const orientation = orientations.find(item => item.key === fixture.orientation)
    await chooseFilter(categoryGroup, category.label)
    await chooseFilter(orientationGroup, orientation.label)
    const expected = expectedFor(records, category, orientation)
    await expectCards(expected)
    await cardFor(fixture).locator('button.polaroid').click()
    await expectDetail(fixture, expected.indexOf(fixture), expected.length)
    await page.keyboard.press('Escape')
    await expect(lightbox).toBeHidden()
    await expect(page).toHaveURL(/#\/works$/)
    await expectCards(expected)
  }

  await chooseFilter(categoryGroup, '人物')
  await chooseFilter(orientationGroup, '方形')
  await expectCards([])
  await emptyState.getByRole('button', { name: '重置筛选', exact: true }).click()
  await expect(categoryGroup.getByRole('button', { name: '全部', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(orientationGroup.getByRole('button', { name: '全部方向', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expectCards(records)

  await cardFor(fixtures[0]).locator('button.polaroid').click()
  await expectDetail(fixtures[0], originals.length, records.length)
  for (let index = 1; index < fixtures.length; index += 1) {
    await lightbox.getByTestId('work-next').click()
    await expectDetail(fixtures[index], originals.length + index, records.length)
  }
  for (let index = fixtures.length - 2; index >= 0; index -= 1) {
    await page.keyboard.press('ArrowLeft')
    await expectDetail(fixtures[index], originals.length + index, records.length)
  }
  await page.keyboard.press('ArrowLeft')
  await expectDetail(originals.at(-1), originals.length - 1, records.length)
  await lightbox.getByTestId('work-close').click()
  await expect(lightbox).toBeHidden()
  await expect(page).toHaveURL(/#\/works$/)
  await expectCards(records)

  for (const work of originals) {
    await expect(cardFor(work).locator('.work-dimensions')).toHaveText(dimensionsText(work))
  }
  for (const fixture of fixtures) {
    await expect(cardFor(fixture).locator('.work-dimensions')).toHaveText(dimensionsText(fixture))
    await expectNaturalSize(cardFor(fixture).locator('img'), fixture)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await expectCards(records)
  await expect.poll(() => page.evaluate(() =>
    Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - document.documentElement.clientWidth,
  ), { message: '390px 窄屏作品集页面不应出现横向溢出' }).toBeLessThanOrEqual(0)
  assert.deepEqual(runtimeErrors, [], 'The gallery must not produce pageerror or console error events')
  assert.deepEqual(serverErrors, [], 'The gallery must not produce HTTP 5xx responses')
} finally {
  try {
    await context?.close()
  } finally {
    try {
      await browser?.close()
    } finally {
      try {
        await stopServer(serverProcess)
      } finally {
        if (fixtureDirectory) await rm(fixtureDirectory, { recursive: true, force: true })
      }
    }
  }
}

console.log('作品集方向筛选冒烟测试通过：已验证 16 幅原有作品尺寸保持不变、真实 SVG/PNG 横向/纵向/方形图片导入、全部 24 种分类与方向组合、空状态恢复、卡片与详情精确尺寸、详情浏览、390px 窄屏无横向溢出，以及浏览器和 HTTP 零错误。')
