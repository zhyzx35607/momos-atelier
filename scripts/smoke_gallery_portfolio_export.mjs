import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const appPath = '/momos-atelier/'
const selectedSamples = ['sakura-dream', 'cloud-tea']
const unreadableSample = 'star-postman'

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke_gallery_portfolio_export.mjs\n启动本地 Vite 和 Chromium，验证作品集 HTML 导出、所选内容、内嵌 SVG 资源、不可读作品提示及浏览器错误。')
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
  await Promise.race([exited, delay(2_000)])
  if (server.exitCode === null && server.signalCode === null) {
    server.kill('SIGKILL')
    await exited
  }
}

function decodeSvgDataUrl(dataUrl) {
  const match = /^data:image\/svg\+xml(?:;[^,]*)?,(.*)$/i.exec(dataUrl)
  assert.ok(match, 'Every exported artwork image must use a data:image/svg+xml URL')
  return /;base64,/i.test(dataUrl)
    ? Buffer.from(match[1], 'base64').toString('utf8')
    : decodeURIComponent(match[1])
}

let browser
let context
let offlineContext
let serverProcess
let downloadDirectory

try {
  downloadDirectory = await mkdtemp(join(tmpdir(), 'gallery-portfolio-export-'))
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
  context = await browser.newContext({
    acceptDownloads: true,
    ignoreHTTPSErrors: true,
    viewport: { width: 1280, height: 900 },
    reducedMotion: 'reduce',
  })
  await context.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await context.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 200, body: '' }))
  const runtimeErrors = []
  const serverErrors = []
  const downloads = []
  const monitoredPages = new Set()
  const monitorPage = page => {
    if (monitoredPages.has(page)) return
    monitoredPages.add(page)
    page.on('console', message => {
      if (message.type() === 'error') runtimeErrors.push(message.text())
    })
    page.on('pageerror', error => runtimeErrors.push(error.message))
    page.on('response', response => {
      if (response.status() >= 500) serverErrors.push(`${response.status()} ${response.url()}`)
    })
    page.on('download', download => downloads.push(download))
  }
  context.on('page', monitorPage)

  const page = await context.newPage()
  monitorPage(page)
  await page.goto(appUrl, { waitUntil: 'domcontentloaded' })
  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '作品集', exact: true }).click()
  await page.waitForURL(/#\/works(?:\?|$)/)
  await expect(page.getByRole('heading', { name: '作品集' })).toBeVisible()
  await expect(page.getByTestId('original-work-select')).toHaveCount(16)

  const galleryWorks = await page.locator('.wall-item').evaluateAll(cards => cards.map(card => ({
    id: card.dataset.testid.replace('work-card-', ''),
    title: card.querySelector('.caption .title')?.textContent?.trim(),
    description: card.querySelector('.caption .desc')?.textContent?.trim(),
  })))
  assert.ok(galleryWorks.every(work => work.title && work.description), 'Every sample card must expose a title and description')
  const selectedWorks = galleryWorks.filter(work => selectedSamples.includes(work.id))
  assert.equal(selectedWorks.length, selectedSamples.length, 'Each selected sample must exist in the gallery')

  const exportButton = page.getByTestId('portfolio-export')
  await expect(exportButton).toBeVisible()
  await expect(exportButton).toBeEnabled()
  await exportButton.click()
  await expect(page.getByRole('status')).toHaveText('请先勾选至少一幅作品，再导出作品集网页。')
  assert.equal(downloads.length, 0, 'An empty selection must not start a download')

  const unreadableCard = page.locator(`.wall-item[data-testid="work-card-${unreadableSample}"]`)
  const unreadableSvg = unreadableCard.locator('svg.work-art')
  await expect(unreadableSvg).toHaveCount(1)
  const removedSvg = await unreadableSvg.evaluateHandle(element => {
    const parent = element.parentNode
    const nextSibling = element.nextSibling
    element.remove()
    return { element, parent, nextSibling }
  })
  try {
    await expect(unreadableSvg).toHaveCount(0)
    const unreadableCheckbox = unreadableCard.getByTestId('original-work-select')
    await unreadableCheckbox.click()
    await expect(unreadableCheckbox).not.toBeChecked()
    await expect(page.getByRole('alert')).toHaveText('无法读取“星星邮差”的原始 SVG，请重新尝试。')
    assert.equal(downloads.length, 0, 'An unreadable artwork must not start a download')
  } finally {
    await removedSvg.evaluate(({ element, parent, nextSibling }) => parent.insertBefore(element, nextSibling))
    await removedSvg.dispose()
  }
  await expect(unreadableSvg).toHaveCount(1)

  for (const work of selectedWorks) {
    const checkbox = page.locator(`.wall-item[data-testid="work-card-${work.id}"]`).getByTestId('original-work-select')
    await checkbox.check()
    await expect(checkbox).toBeChecked()
  }

  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 15_000 }),
    exportButton.click(),
  ])
  assert.equal(download.suggestedFilename(), '选中作品集.html', 'The portfolio export must use the expected HTML filename')
  const downloadPath = join(downloadDirectory, '选中作品集.html')
  await download.saveAs(downloadPath)
  assert.equal(await download.failure(), null, 'The portfolio HTML download must complete successfully')

  const exportedHtml = await readFile(downloadPath, 'utf8')
  assert.ok(exportedHtml.length > 0, 'The downloaded portfolio file must not be empty')
  const externalUrls = exportedHtml.match(/(?:https?:\/\/|\/\/)(?!www\.w3\.org\/(?:2000\/svg|1999\/xlink))[^\s"'<>)]*/gi) ?? []
  assert.deepEqual(externalUrls, [], 'The exported portfolio must not reference external asset URLs')

  offlineContext = await browser.newContext({ offline: true, viewport: { width: 1280, height: 900 } })
  offlineContext.on('page', monitorPage)
  const filePage = await offlineContext.newPage()
  const offlineResourceRequests = []
  const exportedFileUrl = pathToFileURL(downloadPath).href
  filePage.on('request', request => {
    if (request.url() !== exportedFileUrl && !request.url().startsWith('data:')) {
      offlineResourceRequests.push(request.url())
    }
  })
  await filePage.goto(exportedFileUrl, { waitUntil: 'load' })
  const exportedText = await filePage.locator('body').innerText()
  for (const work of selectedWorks) {
    assert.ok(exportedText.includes(work.title), `The exported HTML must include selected title “${work.title}”`)
    assert.ok(exportedText.includes(work.description), `The exported HTML must include selected description for “${work.title}”`)
  }
  for (const work of galleryWorks.filter(item => !selectedSamples.includes(item.id))) {
    assert.ok(!exportedText.includes(work.title), `The exported HTML must exclude unselected title “${work.title}”`)
    assert.ok(!exportedText.includes(work.description), `The exported HTML must exclude unselected description for “${work.title}”`)
  }

  const exportedImages = filePage.locator('img')
  await expect(exportedImages).toHaveCount(selectedSamples.length)
  await expect.poll(() => exportedImages.evaluateAll(images => images.every(image => image.complete && image.naturalWidth > 0 && image.naturalHeight > 0))).toBe(true)
  const imageDetails = await exportedImages.evaluateAll(images => images.map(image => ({
    source: image.getAttribute('src') || '',
    loaded: image.complete && image.naturalWidth > 0 && image.naturalHeight > 0,
  })))
  for (const [index, image] of imageDetails.entries()) {
    const svg = decodeSvgDataUrl(image.source)
    assert.match(svg, /^\s*<svg\b/i, `Exported image ${index + 1} must contain a standalone SVG document`)
    const externalSvgUrls = svg.match(/(?:https?:\/\/|\/\/)(?!www\.w3\.org\/(?:2000\/svg|1999\/xlink))[^\s"'<>)]*/gi) ?? []
    assert.deepEqual(externalSvgUrls, [], `Exported image ${index + 1} must not reference external asset URLs`)
    assert.ok(image.loaded, `Exported image ${index + 1} must render when opened from file://`)
  }

  const assetReferences = await filePage.locator('[src], [href], [poster], [data]').evaluateAll(elements => elements.flatMap(element => ['src', 'href', 'poster', 'data'].flatMap(attribute => {
    const value = element.getAttribute(attribute)
    return value === null || /^(?:data:|#)/i.test(value) ? [] : [value]
  })))
  assert.deepEqual(assetReferences, [], 'The exported HTML must not refer to separate local or remote assets')
  assert.deepEqual(offlineResourceRequests, [], 'Opening the portfolio offline must not request separate asset files')
  assert.deepEqual(runtimeErrors, [], 'The export flow must not produce console errors or uncaught page errors')
  assert.deepEqual(serverErrors, [], 'The export flow must not produce HTTP 5xx responses')
  assert.equal(downloads.length, 1, 'Only the requested selected-work portfolio may be downloaded')
  await context.close()
  console.log('作品集 HTML 导出冒烟检查通过：空选择提示、缺失原图反馈、准确的选中内容、内嵌 SVG 数据图片、无外部资源链接、下载文件名及浏览器错误检查均已验证。')
} finally {
  try {
    await offlineContext?.close()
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
          if (downloadDirectory) await rm(downloadDirectory, { recursive: true, force: true })
        }
      }
    }
  }
}
