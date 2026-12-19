import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const appPath = '/momos-atelier/'
const selectedSamples = ['sakura-dream', 'cloud-tea']
const unreadableSample = 'star-postman'
const editedTitle = '云端茶会 "特别版" \'交付\' <script>window.__offlineShowcaseExecuted = true</script>'
const editedDescription = '第一行：中文、空格与引号 "你好" \'云朵\' & < >。\n第二行：<img src=x onerror="window.__offlineShowcaseExecuted = true">\n第三行：这是仅属于当前作品的离线交付说明。'
const editedPalette = ['#246b78', '#246b78', '#fff6db', '#ef996f', '#b9d8b2']
const excludedTitle = '不应交付的另一件副本'
const excludedDescription = '这是另一件作品的私有说明，不得混入当前离线网页。'

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke_gallery_portfolio_export.mjs\n启动本地 Vite 和 Chromium，保留列表导出回归检查，验证详情单作品真实下载及断网打开。设置 OFFLINE_SHOWCASE_EVIDENCE_DIR 可指定持久证据目录，否则使用临时目录且不删除。')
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

async function artworkSnapshot(lightbox) {
  return lightbox.locator('.art svg.work-art').first().evaluate(element => ({
    svg: new XMLSerializer().serializeToString(element),
    scene: element.querySelector('g[stroke-linejoin="round"][stroke-linecap="round"]')?.innerHTML,
    paint: Array.from(element.querySelectorAll('*'), shape => Array.from(shape.attributes)
      .filter(attribute => ['fill', 'stroke', 'stop-color'].includes(attribute.name) && !attribute.value.startsWith('url('))
      .map(attribute => [attribute.name, attribute.value])),
  }))
}

async function storageSnapshot(page) {
  return page.evaluate(() => ({
    local: Object.fromEntries(Object.entries(localStorage).sort()),
    session: Object.fromEntries(Object.entries(sessionStorage).sort()),
    cookies: document.cookie,
  }))
}

let browser
let context
let offlineContext
let serverProcess
let downloadDirectory
let sourcePage
let lastPage
let serverOutput = ''
const assertions = []
const requests = []
const requestRecords = new WeakMap()
const browserLog = []
const stdout = []
const artifacts = []
const result = {
  status: 'running',
  startedAt: new Date().toISOString(),
  sourceHead: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  sourceWorkingTreeDirty: Boolean(execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim()),
  errorCounts: { consoleErrors: 0, pageErrors: 0, http5xxResponses: 0 },
}

function redact(value) {
  let text = String(value)
  for (const directory of [downloadDirectory, root.replace(/\/$/, ''), homedir()].filter(Boolean)) {
    text = text.replaceAll(directory, '[redacted-path]')
  }
  return text.replace(/https?:\/\/(?:127\.0\.0\.1|localhost):\d+/g, 'http://localhost:[port]')
    .replace(/file:\/\/[^\s"'<>)]*/g, 'file://[redacted]')
    .replace(/\/tmp\/[^\s"'<>)]*/g, '[temporary-path]')
}

function log(message) {
  const text = redact(message)
  stdout.push(text)
  console.log(text)
}

function passed(id, details = {}) {
  assertions.push({ id, status: 'passed', ...details })
  log(`PASS ${id}`)
}

function recordRequest(contextName, request) {
  const url = request.url()
  const record = {
    context: contextName,
    protocol: new URL(url).protocol.replace(':', ''),
    resourceType: request.resourceType(),
    target: url.startsWith('data:') ? 'embedded-resource' : url.startsWith('file:') ? 'offline-document' : /^https?:\/\/(?:127\.0\.0\.1|localhost):/.test(url) ? 'app-resource' : 'external-origin',
    responseStatus: null,
  }
  requests.push(record)
  requestRecords.set(request, record)
}

async function screenshot(page, filename) {
  await page.screenshot({ path: join(downloadDirectory, filename), fullPage: true, animations: 'disabled' })
  artifacts.push(filename)
}

try {
  downloadDirectory = process.env.OFFLINE_SHOWCASE_EVIDENCE_DIR
    ? resolve(process.env.OFFLINE_SHOWCASE_EVIDENCE_DIR)
    : await mkdtemp(join(tmpdir(), 'offline-showcase-'))
  await mkdir(downloadDirectory, { recursive: true })
  log(`Offline showcase smoke; source HEAD ${result.sourceHead}; dirty=${result.sourceWorkingTreeDirty}`)
  const port = await unusedPort()
  const appUrl = `http://127.0.0.1:${port}${appPath}`
  serverProcess = spawn(process.execPath, [
    'node_modules/vite/bin/vite.js',
    '--host', '127.0.0.1',
    '--port', String(port),
    '--strictPort',
    '--bypass-lock',
  ], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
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
  context.on('request', request => recordRequest('source', request))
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
      browserLog.push(`${message.type()}: ${redact(message.text())}`)
      if (message.type() === 'error') {
        result.errorCounts.consoleErrors += 1
        runtimeErrors.push(message.text())
      }
    })
    page.on('pageerror', error => {
      browserLog.push(`pageerror: ${redact(error.message)}`)
      result.errorCounts.pageErrors += 1
      runtimeErrors.push(error.message)
    })
    page.on('response', response => {
      const record = requestRecords.get(response.request())
      if (record) record.responseStatus = response.status()
      if (response.status() >= 500) {
        result.errorCounts.http5xxResponses += 1
        serverErrors.push(`${response.status()} ${response.url()}`)
      }
    })
    page.on('download', download => downloads.push(download))
  }
  context.on('page', monitorPage)

  const page = await context.newPage()
  sourcePage = page
  lastPage = page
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
  passed('gallery-navigation-and-sample-metadata', { originalWorks: galleryWorks.length })

  const exportButton = page.getByTestId('portfolio-export')
  await expect(exportButton).toBeVisible()
  await expect(exportButton).toBeEnabled()
  await exportButton.click()
  await expect(page.getByRole('status')).toHaveText('请先勾选至少一幅作品，再导出作品集网页。')
  assert.equal(downloads.length, 0, 'An empty selection must not start a download')
  passed('gallery-empty-selection-no-download')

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
  passed('gallery-unreadable-svg-feedback-no-download')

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
  const downloadPath = join(downloadDirectory, 'selected-portfolio.html')
  await download.saveAs(downloadPath)
  artifacts.push('selected-portfolio.html')
  assert.equal(await download.failure(), null, 'The portfolio HTML download must complete successfully')

  const exportedHtml = await readFile(downloadPath, 'utf8')
  assert.ok(exportedHtml.length > 0, 'The downloaded portfolio file must not be empty')
  const externalUrls = exportedHtml.match(/(?:https?:\/\/|\/\/)(?!www\.w3\.org\/(?:2000\/svg|1999\/xlink))[^\s"'<>)]*/gi) ?? []
  assert.deepEqual(externalUrls, [], 'The exported portfolio must not reference external asset URLs')

  offlineContext = await browser.newContext({ offline: true, viewport: { width: 1280, height: 900 } })
  offlineContext.on('page', monitorPage)
  offlineContext.on('request', request => recordRequest('gallery-offline', request))
  const filePage = await offlineContext.newPage()
  const offlineResourceRequests = []
  const exportedFileUrl = pathToFileURL(downloadPath).href
  filePage.on('request', request => {
    if (request.url() !== exportedFileUrl && !request.url().startsWith('data:')) {
      offlineResourceRequests.push(request.url())
    }
  })
  await filePage.goto(exportedFileUrl, { waitUntil: 'load' })
  await expect(filePage.locator('h1')).toBeVisible()
  const exportedText = await filePage.locator('body').innerText()
  for (const work of selectedWorks) {
    assert.ok(exportedText.includes(work.title), `The exported HTML must include selected title “${work.title}”`)
    assert.ok(exportedText.includes(work.description), `The exported HTML must include selected description for “${work.title}”`)
    await expect(filePage.getByRole('heading', { name: work.title, exact: true })).toBeVisible()
    await expect(filePage.getByText(work.description, { exact: true })).toBeVisible()
  }
  for (const work of galleryWorks.filter(item => !selectedSamples.includes(item.id))) {
    assert.ok(!exportedText.includes(work.title), `The exported HTML must exclude unselected title “${work.title}”`)
    assert.ok(!exportedText.includes(work.description), `The exported HTML must exclude unselected description for “${work.title}”`)
  }

  const exportedImages = filePage.locator('img')
  await expect(exportedImages).toHaveCount(selectedSamples.length)
  for (const image of await exportedImages.all()) await expect(image).toBeVisible()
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
  await screenshot(filePage, 'gallery-offline.png')
  passed('gallery-download-offline-content-svg-assets-and-errors', { selectedWorks: selectedWorks.length, embeddedImages: imageDetails.length, downloads: downloads.length })

  for (const checkbox of await page.getByTestId('original-work-select').all()) await checkbox.uncheck()
  await expect(page.locator('[data-testid="original-work-select"]:checked')).toHaveCount(0)

  const workCard = id => page.locator(`div[data-testid="work-card-${id}"]`)
  await workCard('cloud-tea').locator('.polaroid').click()
  const lightbox = page.getByTestId('work-lightbox')
  await expect(lightbox).toBeVisible()
  const original = await artworkSnapshot(lightbox)
  assert.ok(original.scene, 'The source detail must expose a real scene')
  await lightbox.getByTestId('work-close').click()

  const copyFromGallery = async (sourceId, title, description, palette) => {
    const previousIds = await page.evaluate(() => JSON.parse(localStorage.getItem('momo-work-duplicates-v1') || '[]').map(work => work.id))
    await workCard(sourceId).getByTestId('work-copy').click()
    const editor = page.getByTestId('work-copy-editor')
    await expect(editor).toBeVisible()
    await editor.getByTestId('work-copy-title').fill(title)
    await editor.getByTestId('work-copy-description').fill(description)
    for (const [index, color] of (palette || []).entries()) await editor.getByTestId(`work-copy-color-${index}`).fill(color)
    await editor.getByTestId('work-copy-save').click()
    await expect(editor.getByRole('status')).toContainText('保存')
    await editor.getByTestId('work-copy-close').click()
    await expect(editor).toBeHidden()
    return page.evaluate(ids => JSON.parse(localStorage.getItem('momo-work-duplicates-v1') || '[]').find(work => !ids.includes(work.id))?.id, previousIds)
  }
  const copiedId = await copyFromGallery('cloud-tea', editedTitle, editedDescription, editedPalette)
  assert.ok(copiedId, 'The real editor must save a distinct artwork copy')
  const excludedId = await copyFromGallery('sakura-dream', excludedTitle, excludedDescription)
  assert.ok(excludedId && excludedId !== copiedId, 'A separate unselected copy must exist')
  await workCard('cloud-tea').locator('.polaroid').click()
  await expect(lightbox).toBeVisible()
  const unchangedOriginal = await artworkSnapshot(lightbox)
  assert.deepEqual(unchangedOriginal.scene, original.scene, 'Editing a copy must not change the original scene')
  assert.deepEqual(unchangedOriginal.paint, original.paint, 'Editing a copy must not change the original palette')
  await lightbox.getByTestId('work-close').click()
  await workCard(copiedId).locator('.polaroid').click()
  await expect(lightbox).toBeVisible()
  await expect(lightbox.locator('.lightbox-header h2')).toHaveText(editedTitle)
  assert.equal(await lightbox.locator('.lightbox-details > p').first().textContent(), editedDescription)
  const edited = await artworkSnapshot(lightbox)
  assert.deepEqual(edited.scene.replace(/#[\da-f]{6}/gi, '[color]'), original.scene.replace(/#[\da-f]{6}/gi, '[color]'), 'The edited copy must keep the non-default source scene')
  assert.notDeepEqual(edited.paint, original.paint, 'The edited palette must appear in the actual detail image')
  await page.evaluate(() => {
    localStorage.setItem('offline-showcase-local-sentinel', 'synthetic-local-private-value')
    sessionStorage.setItem('offline-showcase-session-sentinel', 'synthetic-session-private-value')
    document.cookie = 'offline-showcase-cookie=synthetic-cookie-private-value; path=/; SameSite=Lax'
  })
  const sourceStorage = await storageSnapshot(page)
  const detailExport = lightbox.getByTestId('work-offline-export')
  await expect(detailExport).toBeVisible()
  await expect(detailExport).toBeEnabled()
  await expect(page.locator('[data-testid="original-work-select"]:checked')).toHaveCount(0)
  await screenshot(page, 'source-detail.png')
  passed('single-work-real-editor-copy-detail-and-custom-artwork')
  const [singleDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 15_000 }),
    detailExport.click(),
  ])
  assert.equal(singleDownload.suggestedFilename(), `${copiedId}-offline.html`, 'The detail action must download the current artwork HTML')
  const singlePath = join(downloadDirectory, 'single-work.html')
  await singleDownload.saveAs(singlePath)
  artifacts.push('single-work.html')
  assert.equal(await singleDownload.failure(), null, 'The single-work HTML download must finish')
  await expect(lightbox.getByTestId('work-offline-feedback')).toBeVisible()
  assert.deepEqual(await storageSnapshot(page), sourceStorage, 'Export must not modify localStorage, sessionStorage, or cookies')
  const singleHtml = await readFile(singlePath, 'utf8')
  assert.ok(singleHtml.length > 0, 'The single-work download must not be empty')
  for (const privateValue of ['offline-showcase-local-sentinel', 'synthetic-local-private-value', 'offline-showcase-session-sentinel', 'synthetic-session-private-value', 'offline-showcase-cookie', 'synthetic-cookie-private-value', 'momo-work-duplicates-v1', 'momo-work-originals-v1', excludedTitle, excludedDescription, copiedId, excludedId]) {
    assert.ok(!singleHtml.includes(privateValue), 'The HTML must exclude unrelated works, storage, cookies, and backup identifiers')
  }
  for (const work of galleryWorks) {
    for (const marker of [work.id, work.title, work.description]) {
      assert.ok(!singleHtml.includes(marker), `当前作品原始 HTML 不得包含原作“${work.title}”的独特标记`)
    }
  }
  assert.equal(downloads.length, 2, 'Only the list and explicitly requested current-work HTML downloads may occur')
  passed('single-work-actual-download-and-storage-isolation')

  await offlineContext.close()
  offlineContext = undefined
  await context.close()
  context = undefined
  await stopServer(serverProcess)
  assert.ok(serverProcess.exitCode !== null || serverProcess.signalCode !== null, 'Vite must be stopped before offline single-work verification')
  passed('source-context-closed-and-vite-stopped')
  offlineContext = await browser.newContext({ offline: true, viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' })
  assert.deepEqual(await offlineContext.storageState(), { cookies: [], origins: [] }, 'The offline browser context must start without source cookies or localStorage')
  offlineContext.on('page', monitorPage)
  offlineContext.on('request', request => recordRequest('single-offline', request))
  const singlePage = await offlineContext.newPage()
  lastPage = singlePage
  const singleFileUrl = pathToFileURL(singlePath).href
  const singleResourceRequests = []
  singlePage.on('request', request => {
    if (request.url() !== singleFileUrl && !request.url().startsWith('data:')) singleResourceRequests.push(request.url())
  })
  await singlePage.goto(singleFileUrl, { waitUntil: 'load' })
  assert.equal(await singlePage.title(), editedTitle, 'The document title must preserve escaped special characters')
  assert.equal(await singlePage.locator('h1').textContent(), editedTitle)
  assert.equal(await singlePage.locator('article h2').textContent(), editedTitle)
  assert.equal(await singlePage.locator('article p').textContent(), editedDescription, 'Chinese, quotes, literal HTML, and description line breaks must survive exactly')
  await expect(singlePage.locator('h1')).toBeVisible()
  await expect(singlePage.locator('article h2')).toBeVisible()
  await expect(singlePage.locator('article p')).toBeVisible()
  await expect(singlePage.locator('article')).toHaveCount(1)
  const singleImage = singlePage.locator('img')
  await expect(singleImage).toHaveCount(1)
  await expect(singleImage).toBeVisible()
  await expect.poll(() => singleImage.evaluate(image => image.complete && image.naturalWidth > 0 && image.naturalHeight > 0)).toBe(true)
  const singleSvg = decodeSvgDataUrl(await singleImage.getAttribute('src'))
  assert.equal(singleSvg, edited.svg, 'The embedded image must exactly equal the current edited detail SVG, not a default or another work')
  assert.deepEqual(singleHtml.match(/(?:https?:\/\/|\/\/)(?!www\.w3\.org\/(?:2000\/svg|1999\/xlink))[^\s"'<>)]*/gi) ?? [], [], 'The single-work HTML must not reference remote assets')
  const singleText = await singlePage.locator('body').innerText()
  for (const work of galleryWorks) {
    assert.ok(!singleText.includes(work.title), 'The single-work file must exclude every original title')
    assert.ok(!singleText.includes(work.description), 'The single-work file must exclude every original description')
  }
  assert.ok(!singleText.includes(excludedTitle) && !singleText.includes(excludedDescription), 'The other edited copy must be absent')
  await expect(singlePage.locator('script, iframe, object, embed, link[rel="stylesheet"]')).toHaveCount(0)
  assert.equal(await singlePage.evaluate(() => window.__offlineShowcaseExecuted), undefined, 'Literal user markup must never execute')
  const unsafeAttributes = await singlePage.locator('*').evaluateAll(elements => elements.flatMap(element => Array.from(element.attributes)
    .filter(attribute => /^on/i.test(attribute.name) || (['src', 'href', 'poster', 'data'].includes(attribute.name) && !/^(?:data:|#)/i.test(attribute.value)))
    .map(attribute => attribute.name)))
  assert.deepEqual(unsafeAttributes, [], 'The offline DOM must have no executable handlers or separate asset references')
  const styles = await singlePage.locator('article').evaluate(element => ({
    border: getComputedStyle(element).borderTopStyle,
    background: getComputedStyle(element).backgroundColor,
    whitespace: getComputedStyle(element.querySelector('p')).whiteSpace,
  }))
  assert.equal(styles.border, 'solid', 'Inline card styles must load offline')
  assert.equal(styles.background, 'rgb(255, 255, 255)')
  assert.equal(styles.whitespace, 'pre-wrap', 'Description line breaks must remain visibly formatted')
  assert.equal(await singlePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'Desktop offline page must not overflow horizontally')
  await screenshot(singlePage, 'single-offline-desktop.png')
  await singlePage.setViewportSize({ width: 390, height: 844 })
  await expect(singlePage.locator('h1')).toBeVisible()
  await expect(singlePage.locator('article h2')).toBeVisible()
  await expect(singlePage.locator('article p')).toBeVisible()
  await expect(singleImage).toBeVisible()
  assert.equal(await singlePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'Mobile offline page must not overflow horizontally')
  await screenshot(singlePage, 'single-offline-mobile.png')
  assert.deepEqual(singleResourceRequests, [], 'The fresh offline file must request no assets other than its own embedded data')
  assert.deepEqual(runtimeErrors, [], 'Both export flows and offline files must have no browser runtime errors')
  assert.deepEqual(serverErrors, [], 'Both export flows must have no HTTP 5xx responses')
  assert.equal(downloads.length, 2, 'No unintended downloads may occur')
  passed('single-work-fresh-offline-content-svg-escaping-styles-desktop-mobile-and-errors', { embeddedImages: 1, separateAssetRequests: singleResourceRequests.length })
  result.status = 'passed'
  log('作品集列表与详情离线网页冒烟检查通过；Vite 已停止，单作品文件已在全新断网 Chromium 上验证。')
} catch (error) {
  result.status = 'failed'
  result.error = redact(error.stack || error.message)
  assertions.push({ id: 'smoke-failure', status: 'failed', message: redact(error.message) })
  log(result.error)
  for (const candidate of [lastPage, sourcePage]) {
    if (candidate && !candidate.isClosed()) {
      await screenshot(candidate, 'failure.png').catch(() => {})
      break
    }
  }
  process.exitCode = 1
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
          if (downloadDirectory) {
            result.finishedAt = new Date().toISOString()
            result.assertions = assertions.length
            result.artifacts = []
            for (const filename of artifacts) {
              const content = await readFile(join(downloadDirectory, filename))
              result.artifacts.push({ filename, bytes: content.length, sha256: createHash('sha256').update(content).digest('hex') })
            }
            log(`Evidence retained; ${result.status}; ${assertions.filter(item => item.status === 'passed').length} checks passed.`)
            log(`错误计数：console.error=${result.errorCounts.consoleErrors}；pageerror=${result.errorCounts.pageErrors}；HTTP 5xx=${result.errorCounts.http5xxResponses}。`)
            await Promise.all([
              writeFile(join(downloadDirectory, 'requests.json'), `${JSON.stringify(requests, null, 2)}\n`),
              writeFile(join(downloadDirectory, 'assertions.json'), `${JSON.stringify(assertions, null, 2)}\n`),
              writeFile(join(downloadDirectory, 'result.json'), `${JSON.stringify(result, null, 2)}\n`),
              writeFile(join(downloadDirectory, 'vite.log'), redact(serverOutput)),
              writeFile(join(downloadDirectory, 'browser.log'), `${browserLog.join('\n')}\n`),
              writeFile(join(downloadDirectory, 'stdout.log'), `${stdout.join('\n')}\n`),
            ])
          }
        }
      }
    }
  }
}
