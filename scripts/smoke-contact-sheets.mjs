import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const port = Number(process.env.CONTACT_SHEET_PORT || 4192)
const origin = `http://127.0.0.1:${port}`
const appUrl = `${origin}/momos-atelier/`
const projectId = 'contact-sheet-smoke-project'
const projectName = '选图册烟测委托'
const projectTitle = '十一幅作品选图册'
const creatorCredit = '桃子画室'
const sampleImagePath = join(root, 'public/contact-sheet-example.svg')
const originalSampleImageHash = createHash('sha256').update(await readFile(sampleImagePath)).digest('hex')
const editedTitle = '月光下的小花'
const editedNote = '请保留这处柔和的月色。'
const longAsciiTitle = `${'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.repeat(2)}ABCDEFGH`
const dimensions = [
  [600, 300], [300, 600], [640, 360], [360, 640], [500, 500],
  [720, 480], [480, 720], [900, 300], [300, 900], [640, 512], [512, 640],
]

function projectImage(index, width, height) {
  const hue = (index * 37 + 8) % 360
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="hsl(${hue} 52% 82%)"/><circle cx="${Math.round(width * .32)}" cy="${Math.round(height * .43)}" r="${Math.round(Math.min(width, height) * .2)}" fill="hsl(${(hue + 82) % 360} 55% 56%)"/><path d="M0 ${Math.round(height * .79)} Q${Math.round(width * .5)} ${Math.round(height * .48)} ${width} ${Math.round(height * .8)} V${height} H0Z" fill="hsl(${(hue + 160) % 360} 42% 44%)"/></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

const assets = dimensions.map(([width, height], index) => ({
  id: `contact-smoke-${index + 1}`,
  name: `烟测作品${String(index + 1).padStart(2, '0')}.png`,
  type: 'image/png',
  dataUrl: projectImage(index, width, height),
  width,
  height,
  sizeBytes: 0,
  selectedForDelivery: false,
}))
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

async function checkLayout(page, size, expectedPages) {
  await setPageSize(page, size)
  const pages = page.locator('.sheet-page')
  assert.equal(await pages.count(), expectedPages, `每页 ${size} 张时预览自动分页正确`)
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
let serverProcess
let scratch
let browserTemp
const originalTmpdir = process.env.TMPDIR

try {
  const app = startApp()
  serverProcess = app.server
  await waitForApp(app.server, app.getOutput)

  // 完整 Chromium 带内置 PDF 查看器；默认 headless shell 无法打开 PDF。
  // Chromium 将配置目录放在 TMPDIR。经 /proc/self/cwd 访问可保持路径短，
  // 同时让 Chromium 配置与 PDF 留在仓库内，退出时统一清理。
  process.chdir(root)
  assert.equal(await realpath('/proc/self/cwd'), await realpath(root), '临时目录的真实位置位于仓库工作区')
  browserTemp = await mkdtemp('/proc/self/cwd/.contact-sheet-chromium-')
  process.env.TMPDIR = browserTemp
  browser = await chromium.launch({
    channel: 'chromium',
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox', '--allow-file-access-from-files'],
  })
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()
  const runtimeErrors = []
  page.on('pageerror', (error) => runtimeErrors.push(error.message))
  await page.goto(appUrl, { waitUntil: 'domcontentloaded' })
  const pngAssets = await page.evaluate(async (sourceAssets) => Promise.all(sourceAssets.map(async (asset) => {
    const image = new Image()
    image.src = asset.dataUrl
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = asset.width
    canvas.height = asset.height
    canvas.getContext('2d').drawImage(image, 0, 0)
    return { ...asset, dataUrl: canvas.toDataURL('image/png') }
  })), assets)
  const originalBoard = JSON.stringify({ briefId: projectId, image: {}, requests: [], assets: pngAssets })
  const originalImageHashes = imageHashes(originalBoard)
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
  await page.locator('.sheet-item').first().waitFor({ state: 'attached' })
  assert.equal(await page.locator('.sheet-item').count(), 2, '作品列表选择的两幅作品进入选图册')
  const sampleSource = page.locator('.source-option').filter({ hasText: '月下游园（原创示例）' })
  await sampleSource.getByRole('checkbox').check()
  const samplePreview = page.locator('.sheet-item img[src$="contact-sheet-example.svg"]')
  await samplePreview.waitFor({ state: 'attached' })
  assert.ok(await samplePreview.evaluate((image) => image.complete && image.naturalWidth > 0), '选图册可以读取内置原创示例图')
  await sampleSource.getByRole('checkbox').uncheck()
  assert.equal(await page.locator('.sheet-item').count(), 2, '移除示例后保留作品列表中选择的作品')
  await page.getByLabel('添加本地图片').setInputFiles(sampleImagePath)
  const uploadedSource = page.locator('.source-option').filter({ hasText: 'contact-sheet-example' })
  await uploadedSource.waitFor({ state: 'visible' })
  assert.equal(await uploadedSource.getByRole('checkbox').isChecked(), true, '本地文件选择后自动加入选图册')
  const uploadedPreview = page.locator('.sheet-item img[src^="data:image/svg+xml;base64,"]')
  await uploadedPreview.waitFor({ state: 'attached' })
  await page.waitForFunction(() => {
    const image = document.querySelector('.sheet-item img[src^="data:image/svg+xml;base64,"]')
    return image?.complete && image.naturalWidth > 0
  })
  await uploadedSource.getByRole('checkbox').uncheck()
  assert.equal(await page.locator('.sheet-item').count(), 2, '移除上传图片后保留之前选择的作品')
  for (const [fit, aspectRatio] of [['cover', 'xMidYMid slice'], ['contain', 'xMidYMid meet']]) {
    await page.getByTestId('image-fit').selectOption(fit)
    assert.deepEqual(await page.locator('.item-art > svg').evaluateAll((images) =>
      images.map((image) => image.getAttribute('preserveAspectRatio')),
    ), [aspectRatio, aspectRatio], '作品集图片响应完整显示与裁切设置')
  }

  // 从委托工作台项目入口进入，并用真实的项目原图做 11 张打印验证。
  await page.goto(`${appUrl}#/commission-inbox`, { waitUntil: 'domcontentloaded' })
  await page.getByTestId(`contact-sheet-${projectId}`).click()
  await page.waitForURL(new RegExp(`#\\/contact-sheet\\?.*projectId=${projectId}`))
  await page.getByRole('link', { name: '返回委托工作台' }).click()
  await page.waitForURL(/#\/commission-inbox$/)
  await page.getByTestId(`contact-sheet-${projectId}`).click()
  await page.waitForURL(new RegExp(`#\\/contact-sheet\\?.*projectId=${projectId}`))
  const projectSources = page.locator('.source-option').filter({ hasText: '委托项目' })
  await projectSources.first().waitFor({ state: 'attached' })
  assert.equal(await projectSources.count(), assets.length, '委托项目提供十一张可选原图')
  const sourceCheckboxes = projectSources.locator('input[type="checkbox"]')
  for (let index = 0; index < assets.length; index += 1) await sourceCheckboxes.nth(index).check()

  const items = page.locator('.sheet-item')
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
  const dimensionsInBrowser = await page.locator('.sheet-item img').evaluateAll((images) =>
    images.map((image) => [image.naturalWidth, image.naturalHeight]),
  )
  const reorderedDimensions = [dimensions[1], dimensions[2], dimensions[3], dimensions[0], ...dimensions.slice(4)]
  assert.deepEqual(dimensionsInBrowser, reorderedDimensions, '浏览器按新顺序读取了十一张不同宽高比的原图')

  scratch = await mkdtemp(join(root, '.contact-sheet-smoke-'))
  const fourUpPdf = join(scratch, '四张一页.pdf')
  const nineUpPdf = join(scratch, '九张一页.pdf')
  const fourUpLongTextPdf = join(scratch, '四张一页-长文字.pdf')
  const nineUpLongTextPdf = join(scratch, '九张一页-长文字.pdf')

  await setImageFit(page, 'contain')
  await checkLayout(page, 4, 3)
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
  await checkLayout(page, 9, 2)
  await page.pdf({ path: nineUpPdf, format: 'A4', printBackground: true, preferCSSPageSize: true })
  assertPdfText(nineUpPdf, 2)
  await openAndCheckPdf(context, nineUpPdf, 2)

  await page.getByTestId('contact-sheet-title').fill(longAsciiTitle)
  await page.getByTestId('creator-credit').fill(longAsciiTitle)
  await page.pdf({ path: nineUpLongTextPdf, format: 'A4', printBackground: true, preferCSSPageSize: true })
  assertPdfText(nineUpLongTextPdf, 2, longAsciiTitle, longAsciiTitle)
  await openAndCheckPdf(context, nineUpLongTextPdf, 2)

  await page.evaluate(() => {
    window.contactSheetPrintEvents = 0
    window.addEventListener('beforeprint', () => { window.contactSheetPrintEvents += 1 })
  })
  await page.getByTestId('print-contact-sheet').click()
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
  assert.deepEqual(runtimeErrors, [], '两个入口及打印流程没有浏览器运行错误')

  console.log(`实际浏览器版本：Chromium ${browser.version()}。`)
  console.log('选图册浏览器冒烟通过，已验证两个入口、勾选排序、标题备注、项目名称与可选署名、完整显示和裁切、跨页连续编号、浏览器打印入口及 PDF。')
  console.log('四张布局保存为 3 页 A4 PDF，九张布局保存为 2 页 A4 PDF。短标题与 80 字连续拉丁标题、署名均已重新打开并核验文字边界、分页及十一幅图像。')
  console.log(`十一张 PNG 原图逐张 SHA-256 均保持不变，原图记录哈希 ${originalImageHash}（操作前后相同）。`)
  console.log(`首张项目原图 SHA-256 ${originalImageHashes[0].sha256}（操作前后相同）；原创示例 SVG 文件 SHA-256 ${originalSampleImageHash}（操作前后相同）。`)
  await context.close()
} finally {
  await browser?.close()
  if (originalTmpdir === undefined) delete process.env.TMPDIR
  else process.env.TMPDIR = originalTmpdir
  if (browserTemp) await rm(browserTemp, { recursive: true, force: true })
  if (serverProcess && serverProcess.exitCode === null) {
    serverProcess.kill('SIGTERM')
    await Promise.race([
      new Promise((resolve) => serverProcess.once('exit', resolve)),
      delay(5_000),
    ])
    if (serverProcess.exitCode === null) serverProcess.kill('SIGKILL')
  }
  if (scratch) await rm(scratch, { recursive: true, force: true })
}
