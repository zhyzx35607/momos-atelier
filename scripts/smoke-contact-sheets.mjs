import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { basename, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const chromiumPath = process.env.CHROMIUM_PATH ? resolve(process.env.CHROMIUM_PATH) : undefined
const port = Number(process.env.CONTACT_SHEET_PORT || 4192)
const origin = `http://127.0.0.1:${port}`
const appUrl = `${origin}/momos-atelier/`
const missingImageUrl = `${appUrl}contact-sheet-smoke-missing-image.png`
const projectId = 'contact-sheet-smoke-project'
const projectName = '选图册烟测委托'
const projectTitle = '十一幅作品选图册'
const creatorCredit = '桃子画室'
const sampleImagePath = join(root, 'public/contact-sheet-example.svg')
const originalSampleImageHash = createHash('sha256').update(await readFile(sampleImagePath)).digest('hex')
const evidenceDirectory = resolve(root, process.env.CONTACT_SHEET_OUTPUT_DIR || '.tmp/contact-sheet-smoke')
const editedTitle = '月光下的小花'
const editedNote = '请保留这处柔和的月色。'
const longAsciiTitle = `${'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.repeat(2)}ABCDEFGH`
const dimensions = [
  [600, 300], [300, 600], [640, 360], [360, 640], [500, 500],
  [720, 480], [480, 720], [900, 300], [300, 900], [640, 512], [512, 640],
]

const artworkPaths = [
  'public/contact-sheet-example.svg',
  'public/artwork-review-example.svg',
  'public/artwork-delivery-example.svg',
  'public/artwork-positioned-feedback-v1.svg',
  'public/artwork-positioned-feedback-v2.svg',
  'public/watermarked-preview-landscape.svg',
  'public/watermarked-preview-portrait.svg',
  'public/watermarked-preview-transparent.svg',
  'e2e/fixtures/revision-compare-before.svg',
  'e2e/fixtures/revision-compare-after.svg',
  'public/artwork-palette-smoke.svg',
]
const artworkSources = await Promise.all(artworkPaths.map(async (path) => {
  const bytes = await readFile(join(root, path))
  return { path, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length }
}))
const assets = await Promise.all(dimensions.map(async ([width, height], index) => ({
  id: `contact-smoke-${index + 1}`,
  name: `烟测作品${String(index + 1).padStart(2, '0')}.png`,
  type: 'image/png',
  dataUrl: `data:image/svg+xml;base64,${(await readFile(join(root, artworkPaths[index]))).toString('base64')}`,
  width,
  height,
  sizeBytes: 0,
  selectedForDelivery: false,
})))
const evidence = { startedAt: new Date().toISOString(), artworkSources, pdfs: [], success: false }
const brief = {
  id: projectId,
  clientName: projectName,
  email: 'smoke@example.invalid',
  idea: '用于验证选图册入口、图片尺寸、打印分页和原图保持不变。',
  status: 'new',
  createdAt: '2026-01-01T00:00:00.000Z',
}

function startApp() {
  const server = spawn(process.execPath, [
    'node_modules/vite/bin/vite.js',
    '--host', '127.0.0.1',
    '--port', String(port),
    '--strictPort',
  ], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  server.stdout.setEncoding('utf8').on('data', (chunk) => { output += chunk })
  server.stderr.setEncoding('utf8').on('data', (chunk) => { output += chunk })
  return { server, getOutput: () => output }
}

async function waitForApp(server, getOutput) {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`Vite 启动失败。\n${getOutput()}`)
    try {
      const response = await fetch(appUrl)
      if (response.ok) return
    } catch { /* Vite 仍在启动。 */ }
    await delay(250)
  }
  throw new Error(`无法访问 ${appUrl}。\n${getOutput()}`)
}

function pdfInfo(pdfPath) {
  return execFileSync('pdfinfo', [pdfPath], { encoding: 'utf8' })
}

function pdfText(pdfPath) {
  return execFileSync('pdftotext', ['-layout', pdfPath, '-'], { encoding: 'utf8' })
}

function assertPdfTextBounds(pdfPath) {
  const bbox = execFileSync('pdftotext', ['-bbox', pdfPath, '-'], { encoding: 'utf8' })
  const pages = [...bbox.matchAll(/<page width="([\d.]+)" height="[\d.]+">([\s\S]*?)<\/page>/gu)]
  assert.ok(pages.length > 0, 'Poppler 可以读取 PDF 文字版面边界')

  for (const [pageIndex, page] of pages.entries()) {
    const pageWidth = Number(page[1])
    const words = [...page[2].matchAll(/<word xMin="([\d.]+)" yMin="[\d.]+" xMax="([\d.]+)" yMax="[\d.]+">[\s\S]*?<\/word>/gu)]
    assert.ok(words.length > 0, `PDF 第 ${pageIndex + 1} 页包含可定位的文字`)
    for (const word of words) {
      assert.ok(Number(word[1]) >= 20, `PDF 第 ${pageIndex + 1} 页文字保持在左侧页边距内`)
      assert.ok(Number(word[2]) <= pageWidth - 20, `PDF 第 ${pageIndex + 1} 页文字保持在右侧页边距内`)
    }
  }
}

function imageHashes(boardValue) {
  return JSON.parse(boardValue).assets.map(({ id, dataUrl }) => {
    const separator = dataUrl.indexOf(',')
    assert.ok(separator > 0, `${id} 保存为有效的图片 data URL`)
    const metadata = dataUrl.slice(0, separator)
    const payload = dataUrl.slice(separator + 1)
    const bytes = /;base64(?:;|$)/iu.test(metadata)
      ? Buffer.from(payload, 'base64')
      : Buffer.from(decodeURIComponent(payload), 'utf8')
    assert.equal(metadata.slice(5).split(';', 1)[0], 'image/png', `${id} 的保存内容为 PNG`)
    assert.deepEqual(bytes.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), `${id} 包含 PNG 源字节签名`)
    return { id, sha256: createHash('sha256').update(bytes).digest('hex') }
  })
}

function pageCount(pdfPath) {
  const match = pdfInfo(pdfPath).match(/^Pages:\s+(\d+)$/m)
  assert.ok(match, 'pdfinfo 可以读取已保存的 PDF')
  return Number(match[1])
}

function assertPdfText(pdfPath, expectedPages, expectedTitle = projectTitle, expectedCredit = creatorCredit) {
  assert.equal(pageCount(pdfPath), expectedPages, 'PDF 页数与作品数量及每页张数相符')
  const text = pdfText(pdfPath)
  const compactText = text.replace(/\s/gu, '')
  for (const value of [expectedTitle, projectName, expectedCredit, editedTitle, editedNote]) {
    assert.ok(compactText.includes(value.replace(/\s/gu, '')), `PDF 包含文字：${value}\n${JSON.stringify(text)}`)
  }
  for (let number = 1; number <= assets.length; number += 1) {
    const label = String(number).padStart(2, '0')
    assert.match(text, new RegExp(`(?:^|\\s)${label}(?:\\s|$)`, 'm'), `PDF 包含连续作品编号 ${label}`)
  }
  const imageRows = execFileSync('pdfimages', ['-list', pdfPath], { encoding: 'utf8' })
    .split('\n').filter((line) => /^\s*\d+\s+\d+\s+image\s/.test(line))
  assert.ok(imageRows.length >= assets.length, 'PDF 中实际包含十一幅作品图像')
  assertPdfTextBounds(pdfPath)
}

async function openAndCheckPdf(context, pdfPath, expectedPages) {
  const pdfPage = await context.newPage()
  await pdfPage.goto(pathToFileURL(pdfPath).href)
  const opened = await pdfPage.waitForFunction(() => document.contentType === 'application/pdf'
    || Boolean(document.querySelector('embed[type="application/pdf"]'))
    || location.href.startsWith('chrome-extension://'), null, { timeout: 15_000 })
  assert.equal(await opened.jsonValue(), true, 'Chromium 已在内置查看器中打开保存的 PDF')
  assert.equal(pageCount(pdfPath), expectedPages, 'Chromium 打开的 PDF 页数正确')
  await pdfPage.close()
}

async function setPageSize(page, count) {
  await page.getByTestId('page-size').selectOption(String(count))
}

async function setImageFit(page, fit) {
  await page.getByTestId('image-fit').selectOption(fit)
  const imageFits = await page.locator('.sheet-item img').evaluateAll((images) =>
    images.map((image) => getComputedStyle(image).objectFit),
  )
  assert.deepEqual(imageFits, Array(assets.length).fill(fit), '项目原图使用所选的完整显示或裁切模式')
}

async function assertLoadedImages(locator, count, message) {
  await expect.poll(() => locator.evaluateAll((images) => images.map((image) =>
    image.complete && image.naturalWidth > 0 && image.naturalHeight > 0,
  )), { message, timeout: 30_000 }).toEqual(Array(count).fill(true))
}

async function checkLayout(page, size, expectedItemCounts) {
  await setPageSize(page, size)
  const pages = page.locator('.sheet-page')
  const expectedPages = expectedItemCounts.length
  assert.equal(await pages.count(), expectedPages, `每页 ${size} 张时预览自动分页正确`)
  const itemsPerPage = await pages.evaluateAll((elements) =>
    elements.map((element) => element.querySelectorAll('.sheet-item').length),
  )
  assert.deepEqual(itemsPerPage, expectedItemCounts, `每页 ${size} 张时每页作品数正确`)
  const displayedNumbers = await page.locator('.item-number').allTextContents()
  assert.deepEqual(
    displayedNumbers.map((value) => Number(value.trim())),
    Array.from({ length: assets.length }, (_, index) => index + 1),
    '预览编号从头到尾连续',
  )
  if (expectedPages > 1) {
    const firstPageCardHeight = await pages.nth(0).locator('.sheet-item').first().evaluate((item) => item.getBoundingClientRect().height)
    const lastPageCardHeight = await pages.nth(expectedPages - 1).locator('.sheet-item').first().evaluate((item) => item.getBoundingClientRect().height)
    assert.ok(Math.abs(firstPageCardHeight - lastPageCardHeight) <= 1, `每页 ${size} 张布局的末页卡片与满页卡片保持相同高度（首 ${firstPageCardHeight}px，末 ${lastPageCardHeight}px）`)
  }
}

let browser
let context
let serverProcess
let scratch
let successLines
const originalCwd = process.cwd()
const tempKey = process.platform === 'win32' ? 'TEMP' : 'TMPDIR'
const originalTemp = process.env[tempKey]
const runtimeErrors = []
const consoleErrors = []
let missingImage404Responses = 0
const failures = []
const recordFailure = (error) => { failures.push(error) }

try {
  await mkdir(evidenceDirectory, { recursive: true })
  await writeFile(join(evidenceDirectory, 'results.json'), `${JSON.stringify(evidence, null, 2)}\n`)
  const app = startApp()
  serverProcess = app.server
  await waitForApp(app.server, app.getOutput)

  // 完整 Chromium 带内置 PDF 查看器；默认 headless shell 无法打开 PDF。
  scratch = await mkdtemp(resolve(process.env.TMPDIR || tmpdir(), 'contact-sheet-smoke-'))
  process.chdir(scratch)
  process.env[tempKey] = process.platform === 'linux' ? '/proc/self/cwd' : scratch
  browser = await chromium.launch({
    channel: 'chromium',
    executablePath: chromiumPath,
    args: ['--no-sandbox', '--allow-file-access-from-files'],
  })
  console.log(`实际浏览器版本：Chromium ${browser.version()}。`)
  evidence.browser = browser.version()
  context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  context.on('console', (message) => {
    if (message.type() !== 'error') return
    consoleErrors.push({ text: message.text(), url: message.location().url })
  })
  context.on('weberror', (error) => runtimeErrors.push(`pageerror: ${error.error().message}`))
  context.on('response', (response) => {
    const status = response.status()
    const url = response.url()
    if (url === missingImageUrl && status === 404 && response.request().resourceType() === 'image') {
      missingImage404Responses += 1
    } else if (status >= 400 && status < 500 || status >= 500) runtimeErrors.push(`HTTP ${status} ${url}`)
  })
  const page = await context.newPage()
  await page.goto(appUrl, { waitUntil: 'domcontentloaded' })
  const pngAssets = await page.evaluate(async (sourceAssets) => Promise.all(sourceAssets.map(async (asset) => {
    const image = new Image()
    image.src = asset.dataUrl
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = asset.width
    canvas.height = asset.height
    canvas.getContext('2d').drawImage(image, 0, 0, asset.width, asset.height)
    return { ...asset, dataUrl: canvas.toDataURL('image/png') }
  })), assets)
  const originalBoard = JSON.stringify({ briefId: projectId, image: {}, requests: [], assets: pngAssets })
  const originalImageHashes = imageHashes(originalBoard)
  evidence.projectImageHashes = originalImageHashes
  console.log(`已读取 ${artworkSources.length} 个仓库本地 SVG 作品文件，按记录尺寸光栅化为 PNG；不使用临时拼接的占位图。`)
  const originalBriefs = JSON.stringify([brief])
  await page.evaluate(({ boardValue, briefValue }) => {
    localStorage.setItem('momo-artwork-review', boardValue)
    localStorage.setItem('momo-commission-briefs-v1', briefValue)
  }, { boardValue: originalBoard, briefValue: originalBriefs })
  await page.reload()

  // 从作品列表进入一次，确认真实列表选择入口与作品选择交互有效。
  await page.locator('nav a[href="#/works"]').first().click()
  await page.locator('.wall-item').first().waitFor({ state: 'attached' })
  assert.ok(await page.locator('.wall-item').count() > 0, '作品列表入口可以正常渲染')
  await page.getByTestId('work-card-sakura-dream').locator('.work-select input').check()
  await page.getByTestId('work-card-cloud-tea').locator('.work-select input').check()
  await page.getByTestId('create-contact-sheet').click()
  await page.waitForURL(/#\/contact-sheet(?:\?.*)?$/)
  const items = page.locator('.sheet-item')
  const printButton = page.getByTestId('print-contact-sheet')
  await expect(items, '作品列表选择的两幅作品进入选图册').toHaveCount(2)
  const portfolioPreviews = items.locator('.item-art > svg.work-art')
  await expect(portfolioPreviews, '选图册使用作品集的 SVG 预览').toHaveCount(2)
  for (const preview of await portfolioPreviews.all()) await expect(preview).toBeVisible()
  const sampleSource = page.locator('.source-option').filter({ hasText: '月下游园（原创示例）' })
  await sampleSource.getByRole('checkbox').check()
  await assertLoadedImages(items.locator('img[src$="contact-sheet-example.svg"]'), 1, '选图册可以读取内置原创示例图')
  await sampleSource.getByRole('checkbox').uncheck()
  assert.equal(await page.locator('.sheet-item').count(), 2, '移除示例后保留作品列表中选择的作品')
  const fileInput = page.getByLabel('添加本地图片')
  await fileInput.setInputFiles(sampleImagePath)
  const uploadedSource = page.locator('.source-option').filter({ hasText: 'contact-sheet-example' })
  await uploadedSource.waitFor({ state: 'visible' })
  assert.equal(await uploadedSource.getByRole('checkbox').isChecked(), true, '本地文件选择后自动加入选图册')
  await assertLoadedImages(items.locator('img[src^="data:image/svg+xml;base64,"]'), 1, '选图册可以读取本地上传的 SVG')
  await uploadedSource.getByRole('checkbox').uncheck()
  assert.equal(await page.locator('.sheet-item').count(), 2, '移除上传图片后保留之前选择的作品')
  await fileInput.setInputFiles({ name: '损坏的本地图片.png', mimeType: 'image/png', buffer: Buffer.from([137, 80, 78, 71]) })
  const uploadError = page.getByTestId('contact-sheet-upload-error')
  await expect(uploadError).toBeVisible()
  await expect(uploadError).toContainText('1 张图片无法读取')
  await expect(page.getByRole('checkbox', { name: '选择损坏的本地图片', exact: true })).toHaveCount(0)
  await expect(items, '跳过损坏的上传图片，保留两幅已选作品').toHaveCount(2)
  await expect(portfolioPreviews).toHaveCount(2)
  await expect(printButton, '跳过损坏上传后仍能打印已选作品').toBeEnabled()
  for (const [fit, aspectRatio] of [['cover', 'xMidYMid slice'], ['contain', 'xMidYMid meet']]) {
    await page.getByTestId('image-fit').selectOption(fit)
    assert.deepEqual(await portfolioPreviews.evaluateAll((images) =>
      images.map((image) => image.getAttribute('preserveAspectRatio')),
    ), [aspectRatio, aspectRatio], '作品集图片响应完整显示与裁切设置')
  }
  const galleryTitle = '画廊入口回读验证'
  await page.getByTestId('contact-sheet-title').fill(galleryTitle)
  await items.first().getByTestId('sheet-item-note').fill('保留画廊选择与草稿备注')
  const galleryDraft = await page.evaluate(() => JSON.parse(sessionStorage.getItem('momo-contact-sheet-draft-v1:portfolio')))
  assert.deepEqual(galleryDraft.items.map(({ id }) => id), ['sakura-dream', 'cloud-tea'], '画廊选择结果写入同一选图册草稿')
  await page.locator('nav a[href="#/works"]').first().click()
  await page.getByTestId('work-card-sakura-dream').locator('.work-select input').check()
  await page.getByTestId('work-card-cloud-tea').locator('.work-select input').check()
  await page.getByTestId('create-contact-sheet').click()
  await expect(items).toHaveCount(2)
  await expect(page.getByTestId('contact-sheet-title')).toHaveValue(galleryTitle)
  await expect(items.first().getByTestId('sheet-item-note')).toHaveValue('保留画廊选择与草稿备注')
  await expect(portfolioPreviews).toHaveCount(2)
  await page.screenshot({ path: join(evidenceDirectory, 'gallery-entry.png'), fullPage: true })
  const galleryPdf = join(evidenceDirectory, 'gallery-entry.pdf')
  await page.pdf({ path: galleryPdf, format: 'A4', printBackground: true, preferCSSPageSize: true })
  assert.ok(pdfText(galleryPdf).replace(/\s/gu, '').includes(galleryTitle), '画廊入口回读的预览实际进入 PDF')
  await openAndCheckPdf(context, galleryPdf, 1)
  evidence.gallery = { selectedIds: galleryDraft.items.map(({ id }) => id), draftRestored: true, previewCount: 2, pdf: basename(galleryPdf) }
  console.log('画廊 /works 勾选两幅作品 → 选图册 → 返回画廊重新进入：草稿标题、备注和两幅 SVG 预览回读通过，已保存 PDF 和截图。')

  // 从委托工作台项目入口进入，并用真实的项目原图做 11 张打印验证。
  await page.evaluate(({ id, assetId }) => {
    sessionStorage.setItem(`momo-contact-sheet-draft-v1:${id}`, JSON.stringify({ items: [
      { id: 'project-image', title: '已移除的初稿' },
      { id: `asset:${assetId}` },
    ] }))
  }, { id: projectId, assetId: assets[0].id })
  await page.goto(`${appUrl}#/commission-inbox`, { waitUntil: 'domcontentloaded' })
  try {
    await page.getByTestId(`contact-sheet-${projectId}`).click()
  } catch (error) {
    const inboxState = await page.evaluate(() => ({
      text: (document.querySelector('.commission-inbox, main') || document.body).innerText.slice(0, 1200),
      links: [...document.querySelectorAll('[data-testid^="contact-sheet-"]')].map((element) => element.getAttribute('data-testid')),
      storedBriefs: localStorage.getItem('momo-commission-briefs-v1'),
      storedBoardLength: localStorage.getItem('momo-artwork-review')?.length,
    })).catch(() => null)
    throw new Error(`委托入口检查失败。\n${page.url()}\n${JSON.stringify(inboxState)}\n${app.getOutput()}`, { cause: error })
  }
  await page.waitForURL(new RegExp(`#\\/contact-sheet\\?.*projectId=${projectId}`))
  await expect(items, '恢复草稿时跳过已缺失的初稿').toHaveCount(1)
  await expect(items.getByTestId('sheet-item-title'), '恢复草稿时保留有效的项目作品').toHaveValue('烟测作品01')
  await assertLoadedImages(items.locator('img'), 1, '草稿中保留的项目作品可正常预览')
  evidence.missingDraft = { missingId: 'project-image', retainedId: `asset:${assets[0].id}`, retainedCount: 1 }
  await page.getByRole('link', { name: '返回委托工作台' }).click()
  await page.waitForURL(/#\/commission-inbox$/)
  await page.getByTestId(`contact-sheet-${projectId}`).click()
  await page.waitForURL(new RegExp(`#\\/contact-sheet\\?.*projectId=${projectId}`))
  const projectSources = page.locator('.source-option').filter({ hasText: '委托项目' })
  await projectSources.first().waitFor({ state: 'attached' })
  assert.equal(await projectSources.count(), assets.length, '委托项目提供十一张可选原图')
  const sourceCheckboxes = projectSources.locator('input[type="checkbox"]')
  for (let index = 0; index < assets.length; index += 1) await sourceCheckboxes.nth(index).check()

  assert.equal(await items.count(), assets.length, '选中的十一幅委托作品进入预览')
  assert.equal(await page.locator('.print-project').first().textContent(), projectName, '项目名称带入打印页')
  assert.equal(await page.getByTestId('creator-credit').inputValue(), '', '创作者署名默认留空')
  assert.equal(await page.locator('.print-page-meta strong').count(), 0, '留空时不打印署名')
  await page.getByTestId('contact-sheet-title').fill(projectTitle)
  await page.getByTestId('creator-credit').fill(creatorCredit)
  const firstTitle = items.first().getByTestId('sheet-item-title')
  const firstNote = items.first().getByTestId('sheet-item-note')
  await firstTitle.fill(editedTitle)
  await firstNote.fill(editedNote)

  await page.getByRole('button', { name: `将 ${editedTitle} 下移` }).click()
  await page.getByRole('button', { name: `将 ${editedTitle} 下移` }).click()
  assert.equal(await items.nth(2).getByTestId('sheet-item-title').inputValue(), editedTitle, '排序按钮会移动对应作品')
  assert.equal(await items.nth(2).getByTestId('sheet-item-note').inputValue(), editedNote, '排序后保留该作品备注')
  await items.nth(2).dragTo(items.nth(3))
  assert.equal(await items.nth(3).getByTestId('sheet-item-title').inputValue(), editedTitle, '真实拖放会移动对应作品')
  assert.equal(await items.nth(3).getByTestId('sheet-item-note').inputValue(), editedNote, '拖放排序后保留该作品备注')
  assert.equal(await items.nth(3).locator('.item-print-title').textContent(), editedTitle, '打印副本同步显示编辑后的作品标题')
  assert.equal(await items.nth(3).locator('.item-print-note').textContent(), editedNote, '打印副本同步显示编辑后的作品备注')
  const projectPreviews = items.locator('img')
  await assertLoadedImages(projectPreviews, assets.length, '十一幅委托作品已加载')
  const dimensionsInBrowser = await projectPreviews.evaluateAll((images) =>
    images.map((image) => [image.naturalWidth, image.naturalHeight]),
  )
  const reorderedDimensions = [dimensions[1], dimensions[2], dimensions[3], dimensions[0], ...dimensions.slice(4)]
  assert.deepEqual(dimensionsInBrowser, reorderedDimensions, '浏览器按新顺序读取了十一张不同宽高比的原图')

  const fourUpPdf = join(evidenceDirectory, 'four-up.pdf')
  const nineUpPdf = join(evidenceDirectory, 'nine-up.pdf')
  const fourUpLongTextPdf = join(evidenceDirectory, 'four-up-long-text.pdf')
  const nineUpLongTextPdf = join(evidenceDirectory, 'nine-up-long-text.pdf')

  await setImageFit(page, 'contain')
  await checkLayout(page, 4, [4, 4, 3])
  await page.getByTestId('sheet-preview').waitFor({ state: 'visible' })
  await page.pdf({ path: fourUpPdf, format: 'A4', printBackground: true, preferCSSPageSize: true })
  assertPdfText(fourUpPdf, 3)
  await openAndCheckPdf(context, fourUpPdf, 3)

  await page.getByTestId('contact-sheet-title').fill(longAsciiTitle)
  await page.getByTestId('creator-credit').fill(longAsciiTitle)
  await page.pdf({ path: fourUpLongTextPdf, format: 'A4', printBackground: true, preferCSSPageSize: true })
  assertPdfText(fourUpLongTextPdf, 3, longAsciiTitle, longAsciiTitle)
  await openAndCheckPdf(context, fourUpLongTextPdf, 3)

  await page.getByTestId('contact-sheet-title').fill(projectTitle)
  await page.getByTestId('creator-credit').fill(creatorCredit)
  await setImageFit(page, 'cover')
  await checkLayout(page, 9, [9, 2])
  await page.pdf({ path: nineUpPdf, format: 'A4', printBackground: true, preferCSSPageSize: true })
  assertPdfText(nineUpPdf, 2)
  await openAndCheckPdf(context, nineUpPdf, 2)

  await page.getByTestId('contact-sheet-title').fill(longAsciiTitle)
  await page.getByTestId('creator-credit').fill(longAsciiTitle)
  await page.pdf({ path: nineUpLongTextPdf, format: 'A4', printBackground: true, preferCSSPageSize: true })
  assertPdfText(nineUpLongTextPdf, 2, longAsciiTitle, longAsciiTitle)
  await openAndCheckPdf(context, nineUpLongTextPdf, 2)
  await page.screenshot({ path: join(evidenceDirectory, 'multi-artwork.png'), fullPage: true })
  for (const pdfPath of [galleryPdf, fourUpPdf, nineUpPdf, fourUpLongTextPdf, nineUpLongTextPdf]) {
    const bytes = await readFile(pdfPath)
    evidence.pdfs.push({ file: basename(pdfPath), pages: pageCount(pdfPath), bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), reopenedInChromium: true })
  }

  await page.evaluate(() => {
    window.contactSheetPrintEvents = 0
    window.addEventListener('beforeprint', () => { window.contactSheetPrintEvents += 1 })
  })
  await printButton.click()
  assert.equal(await page.evaluate(() => window.contactSheetPrintEvents), 1, '打印按钮实际调用浏览器打印入口')

  const boardAfterPrint = await page.evaluate(() => localStorage.getItem('momo-artwork-review'))
  assert.equal(boardAfterPrint, originalBoard, '排序、改备注和打印均未改写委托原图数据')
  const briefsAfterPrint = await page.evaluate(() => localStorage.getItem('momo-commission-briefs-v1'))
  assert.equal(briefsAfterPrint, originalBriefs, '选图册操作没有改写委托原始记录')
  const afterPrintImageHashes = imageHashes(boardAfterPrint)
  assert.deepEqual(afterPrintImageHashes, originalImageHashes, '十一张原图的 PNG 字节 SHA-256 在操作前后逐张相同')

  const originalImageHash = createHash('sha256').update(originalBoard).digest('hex')
  const afterPrintImageHash = createHash('sha256').update(boardAfterPrint).digest('hex')
  assert.equal(afterPrintImageHash, originalImageHash, '打印前后的原图记录 SHA-256 相同')
  const afterSampleImageHash = createHash('sha256').update(await readFile(sampleImagePath)).digest('hex')
  assert.equal(afterSampleImageHash, originalSampleImageHash, '生成选图册、排序和打印没有改动磁盘上的原创示例图文件')
  for (const source of artworkSources) {
    const afterHash = createHash('sha256').update(await readFile(join(root, source.path))).digest('hex')
    assert.equal(afterHash, source.sha256, `${source.path} 的磁盘源文件未改变`)
  }
  evidence.sourceFilesUnchanged = true
  evidence.projectImagesUnchanged = true
  evidence.boardSha256 = originalImageHash
  evidence.multiArtwork = { count: assets.length, fourUpPages: 3, nineUpPages: 2, orderingAndNotesVerified: true }

  const missingImageTitle = '已失效的项目图片'
  await page.route(missingImageUrl, (route) => route.fulfill({ status: 404, contentType: 'text/plain', body: 'Not Found' }))
  await page.evaluate(({ url, title }) => {
    const board = JSON.parse(localStorage.getItem('momo-artwork-review'))
    board.assets.push({ id: 'contact-smoke-missing', name: `${title}.png`, type: 'image/png', dataUrl: url })
    localStorage.setItem('momo-artwork-review', JSON.stringify(board))
  }, { url: missingImageUrl, title: missingImageTitle })
  const [missingResponse] = await Promise.all([
    page.waitForResponse((response) => response.url() === missingImageUrl && response.request().resourceType() === 'image'),
    page.reload(),
  ])
  assert.equal(missingResponse.url(), missingImageUrl, '收到指定项目图片的真实浏览器响应')
  assert.equal(missingResponse.status(), 404, '项目图片夹具返回 404')
  assert.equal(missingImage404Responses, 1, '仅有指定的项目图片收到 404 响应')
  await expect(printButton).toBeEnabled()
  const missingSource = page.getByRole('checkbox', { name: `选择${missingImageTitle}`, exact: true })
  await missingSource.check()
  await expect(items.getByRole('img', { name: missingImageTitle, exact: true })).toHaveAttribute('src', missingImageUrl)
  const imageError = page.getByTestId('contact-sheet-image-error')
  await expect(imageError).toBeVisible()
  await expect(imageError).toContainText('有 1 张图片加载失败')
  await expect(printButton, '选中加载失败的项目图片时禁用打印').toBeDisabled()
  assert.equal(missingImage404Responses, 2, '来源列表和选中预览仅加载两次预期的缺失图片 404')
  await page.screenshot({ path: join(evidenceDirectory, 'missing-resource.png'), fullPage: true })
  await page.getByRole('button', { name: `移除 ${missingImageTitle}`, exact: true }).click()
  await expect(imageError).toBeHidden()
  await expect(missingSource).not.toBeChecked()
  await assertLoadedImages(projectPreviews, assets.length, '移除加载失败的项目图片时保留十一幅有效作品')
  await expect(printButton, '移除加载失败的图片后恢复打印').toBeEnabled()
  evidence.missingResource = { expected404Responses: missingImage404Responses, printingBlocked: true, printingRestoredAfterRemoval: true, retainedImages: assets.length }
  evidence.corruptUpload = { rejected: true, retainedPortfolioItems: 2 }

  successLines = [
    '选图册浏览器冒烟通过，已验证两个入口、作品集与本地 SVG、缺失草稿资源、勾选排序、标题备注、项目名称与可选署名、完整显示和裁切、跨页连续编号、浏览器打印入口及 PDF。',
    '损坏的本地 PNG 已跳过，原有作品仍可打印。项目图片返回 404 时已禁用打印，移除后有效作品保留并恢复打印。',
    '四张布局保存为 3 页 A4 PDF，九张布局保存为 2 页 A4 PDF。短标题与 80 字连续拉丁标题、署名均已重新打开并核验文字边界、分页及十一幅图像。',
    `十一张 PNG 原图逐张 SHA-256 均保持不变，原图记录哈希 ${originalImageHash}（操作前后相同）。`,
    `首张项目原图 SHA-256 ${originalImageHashes[0].sha256}（操作前后相同）；原创示例 SVG 文件 SHA-256 ${originalSampleImageHash}（操作前后相同）。`,
    `持久化证据：${relative(root, evidenceDirectory)}（画廊 PDF、四份多图 PDF、三张截图及 results.json）。`,
  ]
} catch (error) {
  recordFailure(error)
} finally {
  await context?.close().catch(recordFailure)
  await browser?.close().catch(recordFailure)
  process.chdir(originalCwd)
  if (originalTemp === undefined) delete process.env[tempKey]
  else process.env[tempKey] = originalTemp
  if (serverProcess && serverProcess.exitCode === null && serverProcess.signalCode === null) {
    const exited = once(serverProcess, 'exit').catch(recordFailure)
    serverProcess.kill('SIGTERM')
    await Promise.race([exited, delay(5_000, undefined, { ref: false })])
    if (serverProcess.exitCode === null && serverProcess.signalCode === null) serverProcess.kill('SIGKILL')
    await exited
  }
  if (scratch) await rm(scratch, { recursive: true, force: true }).catch(recordFailure)
}

if (missingImage404Responses === 2) {
  for (let index = consoleErrors.length - 1; index >= 0; index -= 1) {
    const { text, url } = consoleErrors[index]
    if (url === missingImageUrl && /^Failed to load resource: the server responded with a status of 404\b/u.test(text)) {
      consoleErrors.splice(index, 1)
    }
  }
}
runtimeErrors.push(...consoleErrors.map(({ text, url }) => `console.error: ${text}${url ? ` (${url})` : ''}`))
if (runtimeErrors.length) {
  recordFailure(new Error(`浏览器运行错误\n${runtimeErrors.join('\n')}`))
}
evidence.finishedAt = new Date().toISOString()
evidence.success = failures.length === 0
evidence.errors = failures.map((error) => error.message)
await writeFile(join(evidenceDirectory, 'results.json'), `${JSON.stringify(evidence, null, 2)}\n`)
if (failures.length === 1) throw failures[0]
if (failures.length > 1) throw new AggregateError(failures, '选图册浏览器冒烟失败')
console.log(successLines.join('\n'))
