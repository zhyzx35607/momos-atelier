import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium, expect as playwrightExpect } from '@playwright/test'
import { works } from '../src/data/works.js'

const expect = playwrightExpect.configure({ timeout: 30_000 })
const root = fileURLToPath(new URL('../', import.meta.url))
const evidenceDirectory = resolve(process.env.WORK_OFFLINE_PREVIEW_EVIDENCE_DIR || join(root, 'evidence/work-offline-preview'))
const copyStorageKey = 'momo-work-duplicates-v1'
const originalStorageKey = 'momo-work-originals-v1'
const sourceId = 'cloud-tea'
const savedTitle = '云端茶会 · 离线展示 <>&"\' ☁'
const savedDescription = [
  '离线保存的中文作品，保留换行与配色。',
  '第二行记录云朵与茶杯。',
  '<img src=x onerror="globalThis.__offlinePreviewProbe=1"><script>globalThis.__offlinePreviewProbe=1</script>',
].join('\n')
const savedPalette = ['#246b78', '#246b78', '#fff6db', '#ef996f', '#b9d8b2']
const privateSentinel = 'SMOKE_PRIVATE_CONFIG_MUST_STAY_IN_BROWSER'
const sessionSentinel = 'SMOKE_SESSION_CREDENTIAL_MUST_STAY_IN_BROWSER'
const unrelatedWork = {
  ...works.find(work => work.id === 'star-postman'),
  id: 'work-copy-unrelated-private-sentinel',
  title: 'SMOKE_UNRELATED_WORK_MUST_STAY_IN_BROWSER',
  sourceId: 'star-postman',
}
const excludedValues = [
  privateSentinel, sessionSentinel, unrelatedWork.id, unrelatedWork.title,
  'smoke-private-config', 'smoke-session-credential', copyStorageKey, originalStorageKey,
]

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法 node scripts/smoke-work-offline-preview.mjs\n通过正式作品编辑、保存和下载入口验证单作品离线展示页，并在停止服务后的全新离线浏览器上下文中打开下载文件。证据使用合成素材和脱敏日志。WORK_OFFLINE_PREVIEW_EVIDENCE_DIR 可指定证据目录，CHROMIUM_PATH 可指定 Chromium。')
  process.exit(0)
}

const result = {
  status: 'running',
  startedAt: new Date().toISOString(),
  checks: [],
  screenshots: [],
  counts: {
    serviceChunks: 0, consoleMessages: 0, consoleErrors: 0, pageErrors: 0,
    failedRequests: 0, httpErrors: 0, downloadEvents: 0,
    offlineDocumentRequests: 0, offlineSeparateRequests: 0,
    downloadedFiles: 0, exclusionChecks: 0,
  },
}
const events = []
const contexts = []
let phase = 'initialize'
let browser
let app
let temporaryDirectory
let failed = false

function record(event, details = {}) {
  events.push({ time: new Date().toISOString(), phase, event, ...details })
}

async function check(name, run) {
  phase = name
  record('check-started')
  await run()
  result.checks.push({ name, status: 'passed' })
  record('check-completed', { status: 'passed' })
  console.log(`PASS ${name}`)
}

function failureKind(error) {
  if (error instanceof assert.AssertionError || error?.matcherResult) return 'assertion'
  if (error?.name === 'TimeoutError') return 'timeout'
  return 'runtime'
}

function recordFailure(error, name = phase) {
  failed = true
  const kind = failureKind(error)
  result.checks.push({ name, status: 'failed', error: kind })
  record('check-completed', { status: 'failed', error: kind })
  console.error(`FAIL ${name} ${kind}`)
}

async function unusedPort() {
  const probe = createServer()
  await new Promise((resolveListen, reject) => {
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', resolveListen)
  })
  const { port } = probe.address()
  await new Promise((resolveClose, reject) => probe.close(error => error ? reject(error) : resolveClose()))
  return port
}

function startApp(port) {
  const server = spawn(process.execPath, [
    'node_modules/vite/bin/vite.js', '--host', '127.0.0.1',
    '--port', String(port), '--strictPort', '--bypass-lock',
  ], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  const state = { server, startupFailed: false }
  for (const [stream, output] of [['stdout', server.stdout], ['stderr', server.stderr]]) {
    output.on('data', chunk => {
      result.counts.serviceChunks += 1
      const text = chunk.toString('utf8')
      const category = /\berror\b|\bfailed\b/i.test(text) ? 'error'
        : /\bready\b/i.test(text) ? 'ready' : /\bvite\b/i.test(text) ? 'startup' : 'output'
      record('service-output', { stream, bytes: chunk.byteLength, lines: text.split('\n').length, category })
    })
  }
  server.on('error', () => {
    state.startupFailed = true
    record('service-error', { status: 'failed' })
  })
  server.on('exit', (code, signal) => record('service-exit', {
    status: code === 0 || signal === 'SIGTERM' || (code === 143 && server.killed) ? 'completed' : 'failed',
    exitCode: code,
    signal: signal === null || signal === 'SIGTERM' || signal === 'SIGKILL' ? signal : 'other',
  }))
  return state
}

async function waitForApp(url, state) {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    assert.ok(!state.startupFailed && state.server.exitCode === null && state.server.signalCode === null)
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(2_000) })).ok) return
    } catch {}
    await delay(200)
  }
  throw new Error('startup-timeout')
}

async function stopServer(server) {
  if (!server?.pid || server.exitCode !== null || server.signalCode !== null) return
  const exited = new Promise(resolveExit => server.once('exit', resolveExit))
  server.kill('SIGTERM')
  const stopped = await Promise.race([exited.then(() => true), delay(2_000).then(() => false)])
  if (!stopped) {
    server.kill('SIGKILL')
    assert.ok(await Promise.race([exited.then(() => true), delay(2_000).then(() => false)]))
  }
}

async function newContext(label, offlineFile) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1100 }, reducedMotion: 'reduce',
    acceptDownloads: true, offline: Boolean(offlineFile),
  })
  contexts.push(context)
  if (!offlineFile) {
    await context.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
    await context.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 200, body: '' }))
  }
  context.on('page', opened => {
    opened.setDefaultTimeout(30_000)
    opened.setDefaultNavigationTimeout(45_000)
    opened.on('console', message => {
      result.counts.consoleMessages += 1
      const type = ['log', 'debug', 'info', 'warning', 'error', 'trace', 'clear', 'assert', 'dir', 'dirxml', 'table', 'count', 'timeEnd', 'startGroup', 'startGroupCollapsed', 'endGroup', 'profile', 'profileEnd'].includes(message.type()) ? message.type() : 'other'
      if (type === 'error') result.counts.consoleErrors += 1
      record('browser-console', { context: label, type, bytes: Buffer.byteLength(message.text(), 'utf8') })
    })
    opened.on('pageerror', () => {
      result.counts.pageErrors += 1
      record('browser-pageerror', { context: label, status: 'failed' })
    })
    opened.on('download', () => {
      result.counts.downloadEvents += 1
      record('browser-download', { context: label, status: 'started' })
    })
  })
  context.on('request', request => {
    if (!offlineFile) return
    const document = request.isNavigationRequest() && request.url() === offlineFile
    if (document) result.counts.offlineDocumentRequests += 1
    else if (!/^(?:data:|blob:)/i.test(request.url())) result.counts.offlineSeparateRequests += 1
    record('offline-request', { context: label, type: document ? 'document' : 'resource' })
  })
  context.on('requestfailed', () => {
    result.counts.failedRequests += 1
    record('browser-requestfailed', { context: label, status: 'failed' })
  })
  context.on('response', response => {
    if (response.status() < 400) return
    result.counts.httpErrors += 1
    record('browser-response', { context: label, status: response.status() })
  })
  return context
}

function svgSnapshot(elementOrMarkup) {
  const element = typeof elementOrMarkup === 'string'
    ? new DOMParser().parseFromString(elementOrMarkup, 'image/svg+xml').documentElement
    : elementOrMarkup
  const scene = element.querySelector('g[stroke-linejoin="round"][stroke-linecap="round"]')
  const geometryNames = ['d', 'points', 'x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'x2', 'y1', 'y2', 'transform']
  return {
    scene: Array.from(scene?.children || [], shape => ({
      tag: shape.tagName,
      geometry: Array.from(shape.attributes)
        .filter(attribute => geometryNames.includes(attribute.name))
        .map(attribute => [attribute.name, attribute.value])
        .sort(([first], [second]) => first.localeCompare(second)),
    })),
    paint: Array.from(element.querySelectorAll('*'), shape => Array.from(shape.attributes)
      .filter(attribute => ['fill', 'stroke', 'stop-color'].includes(attribute.name) && !attribute.value.startsWith('url('))
      .map(attribute => [attribute.name, attribute.value.toLowerCase()])
      .sort(([first], [second]) => first.localeCompare(second))
    ).filter(attributes => attributes.length),
  }
}

async function detailSnapshot(lightbox) {
  return {
    title: (await lightbox.locator('.lightbox-header h2').textContent()).trim(),
    description: (await lightbox.locator('.lightbox-details > p').first().textContent()).trim(),
    artwork: await lightbox.locator('.art svg.work-art').first().evaluate(svgSnapshot),
  }
}

async function storageSnapshot(page) {
  return page.evaluate(() => ({
    local: Object.fromEntries(Object.keys(localStorage).sort().map(key => [key, localStorage.getItem(key)])),
    session: Object.fromEntries(Object.keys(sessionStorage).sort().map(key => [key, sessionStorage.getItem(key)])),
  }))
}

function card(page, id) {
  return page.locator(`.wall-item[data-testid="work-card-${id}"]`)
}

async function openWork(page, id) {
  await card(page, id).locator('.polaroid').click()
  const lightbox = page.getByTestId('work-lightbox')
  await expect(lightbox).toBeVisible()
  return lightbox
}

async function closeWork(lightbox) {
  await lightbox.getByTestId('work-close').click()
  await expect(lightbox).toBeHidden()
}

async function screenshot(target, filename) {
  await target.screenshot({ path: join(evidenceDirectory, filename) })
  result.screenshots.push(filename)
  record('screenshot', { file: filename, status: 'saved' })
}

async function downloadHtml(page, lightbox, filename) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    lightbox.getByTestId('work-offline-download').click(),
  ])
  assert.equal(await download.failure(), null)
  assert.match(download.suggestedFilename(), /^momos-offline-.+\.html$/i)
  const path = join(temporaryDirectory, filename)
  await download.saveAs(path)
  const bytes = await readFile(path)
  assert.ok(bytes.byteLength > 0)
  const html = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  assert.match(html, /<!doctype html>/i)
  for (const value of excludedValues) {
    assert.ok(!html.includes(value))
    result.counts.exclusionChecks += 1
  }
  result.counts.downloadedFiles += 1
  record('download-completed', { status: 'passed', bytes: bytes.byteLength })
  return { path, html }
}

function decodeSvgDataUrl(source) {
  const match = /^data:image\/svg\+xml(?:;[^,]*)?,(.*)$/i.exec(source)
  assert.ok(match)
  return /;base64,/i.test(source) ? Buffer.from(match[1], 'base64').toString('utf8') : decodeURIComponent(match[1])
}

async function verifyOffline(downloaded, label, expected) {
  const fileUrl = pathToFileURL(downloaded.path).href
  const context = await newContext(label, fileUrl)
  const page = await context.newPage()
  await page.goto(fileUrl, { waitUntil: 'load' })
  assert.deepEqual(await page.evaluate(() => ({ protocol: location.protocol, online: navigator.onLine })), { protocol: 'file:', online: false })
  await expect(page.locator('main[data-offline-work]')).toHaveCount(1)
  assert.equal((await page.locator('[data-work-title]').textContent()).trim(), expected.title)
  assert.equal((await page.locator('[data-work-body]').textContent()).trim(), expected.description)
  assert.equal(await page.locator('script').count(), 0)
  assert.equal(await page.evaluate(() => globalThis.__offlinePreviewProbe), undefined)
  assert.equal(await page.locator('[data-work-body] img, [data-work-body] script').count(), 0)
  assert.equal(await page.locator('*').evaluateAll(elements => elements.some(element => Array.from(element.attributes).some(attribute => /^on/i.test(attribute.name)))), false)
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy" i]').getAttribute('content')
  const directives = Object.fromEntries(csp.split(';').map(directive => directive.trim().split(/\s+/)).filter(([name]) => name).map(([name, ...values]) => [name.toLowerCase(), values]))
  for (const directive of ['default-src', 'script-src', 'connect-src', 'object-src', 'base-uri', 'form-action']) assert.deepEqual(directives[directive], ["'none'"])
  assert.ok(directives['img-src'].includes('data:'))
  assert.ok(directives['img-src'].every(value => value === 'data:'))
  const references = await page.locator('[src], [href], [poster], [data], [srcset]').evaluateAll(elements => elements.flatMap(element => ['src', 'href', 'poster', 'data', 'srcset'].flatMap(attribute => {
    const value = element.getAttribute(attribute)
    return value === null || /^(?:data:|#)/i.test(value) ? [] : [true]
  })))
  assert.deepEqual(references, [])
  const css = await page.locator('style').allTextContents()
  assert.ok(css.every(text => !/@import\b|url\s*\(/i.test(text)))
  const image = page.locator('img[data-work-artwork]')
  await expect(image).toHaveCount(1)
  await expect.poll(() => image.evaluate(element => element.complete && element.naturalWidth > 0 && element.naturalHeight > 0)).toBe(true)
  const source = await image.getAttribute('src')
  assert.match(source, /^data:image\//i)
  if (expected.artwork) {
    const svg = decodeSvgDataUrl(source)
    assert.deepEqual(await page.evaluate(svgSnapshot, svg), expected.artwork)
    const svgResources = await page.evaluate(markup => {
      const svgElement = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement
      return svgElement.querySelectorAll('script, foreignObject, image, use').length
    }, svg)
    assert.equal(svgResources, 0)
    assert.equal(await page.locator('[data-work-body]').evaluate(element => getComputedStyle(element).whiteSpace), 'pre-wrap')
  } else {
    assert.equal(source, expected.imageSource)
    assert.deepEqual(await image.evaluate(element => [element.naturalWidth, element.naturalHeight]), expected.dimensions)
  }
  assert.equal(result.counts.offlineSeparateRequests, 0)
  await screenshot(page, `${label}.png`)
  await context.close()
}

try {
  await mkdir(evidenceDirectory, { recursive: true })
  temporaryDirectory = await mkdtemp(join(process.env.TMPDIR || tmpdir(), 'work-offline-preview-'))
  let page
  let authorContext
  let original
  let originalStorage
  let savedWork
  let savedDetail
  let beforeExportStorage
  let savedDownload
  let localDownload
  let localExpected

  await check('start-authoring-app', async () => {
    const port = await unusedPort()
    const appUrl = `http://127.0.0.1:${port}/momos-atelier/`
    app = startApp(port)
    await waitForApp(appUrl, app)
    record('ui-step', { step: 'app-ready' })
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] })
    record('ui-step', { step: 'browser-launched' })
    authorContext = await newContext('author')
    await authorContext.addInitScript(({ origin, copyKey, other, privateValue, sessionValue }) => {
      if (location.origin !== origin || localStorage.getItem(copyKey) !== null) return
      localStorage.setItem(copyKey, JSON.stringify([other]))
      localStorage.setItem('smoke-private-config', privateValue)
      sessionStorage.setItem('smoke-session-credential', sessionValue)
    }, { origin: new URL(appUrl).origin, copyKey: copyStorageKey, other: unrelatedWork, privateValue: privateSentinel, sessionValue: sessionSentinel })
    page = await authorContext.newPage()
    await page.goto(appUrl, { waitUntil: 'domcontentloaded' })
    record('ui-step', { step: 'home-loaded' })
    await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '作品集', exact: true }).click()
    await page.waitForURL(/#\/works(?:\?|$)/)
    record('ui-step', { step: 'gallery-opened' })
    await expect(card(page, sourceId)).toBeVisible()
  })

  await check('create-and-save-chinese-artwork', async () => {
    const sourceArt = await card(page, sourceId).locator('svg.work-art').evaluate(svgSnapshot)
    assert.ok(sourceArt.scene.length > 0)
    assert.notDeepEqual(sourceArt.scene, (await card(page, 'sakura-dream').locator('svg.work-art').evaluate(svgSnapshot)).scene)
    const lightbox = await openWork(page, sourceId)
    original = await detailSnapshot(lightbox)
    originalStorage = await page.evaluate(key => localStorage.getItem(key), originalStorageKey)
    await lightbox.getByTestId('work-detail-copy').click()
    const editor = page.getByTestId('work-copy-editor')
    await expect(editor).toBeVisible()
    await editor.getByTestId('work-copy-title').fill(savedTitle)
    await editor.getByTestId('work-copy-description').fill(savedDescription)
    for (const [index, color] of savedPalette.entries()) await editor.getByTestId(`work-copy-color-${index}`).fill(color)
    const editedArt = await editor.locator('svg.work-art').first().evaluate(svgSnapshot)
    assert.deepEqual(editedArt.scene, original.artwork.scene)
    assert.notDeepEqual(editedArt.paint, original.artwork.paint)
    await editor.getByTestId('work-copy-save').click()
    await expect(editor.getByRole('status')).toHaveText('副本已保存。')
    await expect(editor.getByTestId('work-draft-status')).toBeHidden()
    await editor.getByTestId('work-copy-close').click()
    await expect(editor).toBeHidden()
    const copies = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), copyStorageKey)
    assert.equal(copies.length, 2)
    assert.deepEqual(copies.find(work => work.id === unrelatedWork.id), unrelatedWork)
    savedWork = copies.find(work => work.id !== unrelatedWork.id)
    assert.equal(savedWork.sourceId, sourceId)
    assert.equal(savedWork.sceneId, sourceId)
    assert.notEqual(savedWork.id, sourceId)
    for (const key of ['title', 'en', 'jp']) assert.equal(savedWork[key], savedTitle)
    for (const key of ['desc', 'enDesc', 'jpDesc']) assert.equal(savedWork[key], savedDescription)
    assert.deepEqual(savedWork.palette, savedPalette)
    savedDetail = await detailSnapshot(await openWork(page, savedWork.id))
    assert.deepEqual(savedDetail, { title: savedTitle, description: savedDescription, artwork: editedArt })
    await closeWork(page.getByTestId('work-lightbox'))
    await page.reload({ waitUntil: 'domcontentloaded' })
    const persistedDetail = await openWork(page, savedWork.id)
    assert.deepEqual(await detailSnapshot(persistedDetail), savedDetail)
    await screenshot(persistedDetail, 'saved-work.png')
  })

  await check('download-saved-work-through-details', async () => {
    beforeExportStorage = await storageSnapshot(page)
    savedDownload = await downloadHtml(page, page.getByTestId('work-lightbox'), 'saved-work.html')
    assert.deepEqual(await storageSnapshot(page), beforeExportStorage)
    await expect(page.getByTestId('work-offline-error')).toBeHidden()
  })

  await check('saved-work-and-original-remain-unchanged', async () => {
    await closeWork(page.getByTestId('work-lightbox'))
    const originalDetail = await openWork(page, sourceId)
    assert.deepEqual(await detailSnapshot(originalDetail), original)
    assert.equal(await page.evaluate(key => localStorage.getItem(key), originalStorageKey), originalStorage)
    await screenshot(originalDetail, 'original-after-export.png')
    await closeWork(originalDetail)
    await page.reload({ waitUntil: 'domcontentloaded' })
    assert.deepEqual(await storageSnapshot(page), beforeExportStorage)
    const persistedDetail = await openWork(page, savedWork.id)
    assert.deepEqual(await detailSnapshot(persistedDetail), savedDetail)
    await persistedDetail.getByTestId('work-detail-edit').click()
    const editor = page.getByTestId('work-copy-editor')
    await expect(editor).toBeVisible()
    assert.equal(await editor.getByTestId('work-copy-title').inputValue(), savedTitle)
    assert.equal(await editor.getByTestId('work-copy-description').inputValue(), savedDescription)
    assert.deepEqual(await editor.locator('input[data-testid^="work-copy-color-"]').evaluateAll(inputs => inputs.map(input => input.value)), savedPalette)
    await editor.getByTestId('work-copy-close').click()
    assert.deepEqual(await storageSnapshot(page), beforeExportStorage)
  })

  await check('download-local-image-through-details', async () => {
    const imageSource = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 160
      canvas.height = 120
      const context = canvas.getContext('2d')
      context.fillStyle = '#d5edf1'
      context.fillRect(0, 0, 160, 120)
      context.fillStyle = '#fff6db'
      context.beginPath()
      context.arc(80, 52, 30, 0, Math.PI * 2)
      context.fill()
      context.fillStyle = '#246b78'
      context.fillRect(45, 80, 70, 18)
      return canvas.toDataURL('image/png')
    })
    const fixture = join(temporaryDirectory, '本地云朵.png')
    await writeFile(fixture, Buffer.from(imageSource.split(',')[1], 'base64'))
    await page.getByTestId('gallery-local-files').setInputFiles(fixture)
    const localCard = page.locator('.wall-item[data-testid^="work-card-local-artwork-"]').last()
    await expect(localCard).toBeVisible()
    await localCard.locator('.polaroid').click()
    const lightbox = page.getByTestId('work-lightbox')
    await expect(lightbox).toBeVisible()
    const localImage = lightbox.locator('.art img').first()
    await expect.poll(() => localImage.evaluate(image => image.complete && image.naturalWidth === 160 && image.naturalHeight === 120)).toBe(true)
    localExpected = {
      title: (await lightbox.locator('.lightbox-header h2').textContent()).trim(),
      description: (await lightbox.locator('.lightbox-details > p').first().textContent()).trim(),
      imageSource, dimensions: [160, 120],
    }
    const before = await storageSnapshot(page)
    localDownload = await downloadHtml(page, lightbox, 'local-image.html')
    assert.deepEqual(await storageSnapshot(page), before)
    assert.deepEqual(await storageSnapshot(page), beforeExportStorage)
    await screenshot(lightbox, 'local-image.png')
  })

  await check('stop-authoring-app-before-offline-open', async () => {
    await authorContext.close()
    await stopServer(app.server)
    assert.ok(app.server.exitCode !== null || app.server.signalCode !== null)
  })

  await check('saved-work-renders-in-fresh-offline-context', async () => {
    await verifyOffline(savedDownload, 'offline-preview', savedDetail)
  })

  await check('local-image-renders-in-fresh-offline-context', async () => {
    await verifyOffline(localDownload, 'offline-local-image', localExpected)
  })

  await check('browser-and-download-events-are-clean', async () => {
    assert.equal(result.counts.consoleErrors, 0)
    assert.equal(result.counts.pageErrors, 0)
    assert.equal(result.counts.failedRequests, 0)
    assert.equal(result.counts.httpErrors, 0)
    assert.equal(result.counts.downloadEvents, 2)
    assert.equal(result.counts.downloadedFiles, 2)
    assert.equal(result.counts.offlineDocumentRequests, 2)
    assert.equal(result.counts.offlineSeparateRequests, 0)
  })
} catch (error) {
  recordFailure(error)
  const activePage = contexts.flatMap(context => context.pages()).reverse().find(opened => !opened.isClosed())
  if (activePage) {
    try { await screenshot(activePage, 'failure.png') } catch { record('screenshot', { file: 'failure.png', status: 'failed' }) }
  }
} finally {
  phase = 'cleanup'
  for (const context of contexts) {
    try { await context.close() } catch (error) { recordFailure(error, 'close-browser-context') }
  }
  try { await browser?.close() } catch (error) { recordFailure(error, 'close-browser') }
  try { await stopServer(app?.server) } catch (error) { recordFailure(error, 'stop-authoring-app') }
  try {
    if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true })
    record('temporary-files-removed', { status: 'passed' })
  } catch (error) { recordFailure(error, 'remove-temporary-files') }
  result.status = failed ? 'failed' : 'passed'
  result.completedAt = new Date().toISOString()
  record('script-completed', { status: result.status })
  try {
    await mkdir(evidenceDirectory, { recursive: true })
    await writeFile(join(evidenceDirectory, 'events.jsonl'), `${events.map(event => JSON.stringify(event)).join('\n')}\n`)
    await writeFile(join(evidenceDirectory, 'result.json'), `${JSON.stringify(result, null, 2)}\n`)
  } catch {
    failed = true
    console.error('FAIL write-redacted-evidence runtime')
  }
  if (failed) process.exitCode = 1
  else console.log('PASS work-offline-preview')
}
