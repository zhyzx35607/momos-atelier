import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { inflateRawSync } from 'node:zlib'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const appPath = '/momos-atelier/'
const samples = [
  { id: 'sakura-dream', name: '01-樱花梦境-原图.svg' },
  { id: 'cloud-tea', name: '02-云端下午茶-原图.svg' },
]

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke_gallery_selected_artworks_zip.mjs\n启动本地 Vite 和 Chromium，验证空选择提示、跨分类保留选择、清除选择、原图不可读反馈，以及真实 ZIP 下载中的原始 SVG。')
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

function crc32(contents) {
  let checksum = 0xffffffff
  for (const byte of contents) {
    checksum ^= byte
    for (let bit = 0; bit < 8; bit += 1) {
      checksum = (checksum >>> 1) ^ ((checksum & 1) ? 0xedb88320 : 0)
    }
  }
  return (checksum ^ 0xffffffff) >>> 0
}

function readZipEntries(zip) {
  const endOffset = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  assert.ok(endOffset >= 0 && endOffset + 22 <= zip.length, 'Download must contain a ZIP end record')
  assert.equal(zip.readUInt16LE(endOffset + 4), 0, 'ZIP must be a single-disk archive')
  assert.equal(zip.readUInt16LE(endOffset + 6), 0, 'ZIP central directory must be on the same disk')
  const entryCount = zip.readUInt16LE(endOffset + 10)
  assert.equal(zip.readUInt16LE(endOffset + 8), entryCount, 'ZIP entry counts must agree')
  assert.equal(endOffset + 22 + zip.readUInt16LE(endOffset + 20), zip.length, 'ZIP end record must be complete')
  const directorySize = zip.readUInt32LE(endOffset + 12)
  const directoryOffset = zip.readUInt32LE(endOffset + 16)
  assert.equal(directoryOffset + directorySize, endOffset, 'ZIP central directory must be complete')
  const entries = []
  let offset = directoryOffset

  for (let index = 0; index < entryCount; index += 1) {
    assert.equal(zip.readUInt32LE(offset), 0x02014b50, 'ZIP central directory entry must be readable')
    const flags = zip.readUInt16LE(offset + 8)
    const method = zip.readUInt16LE(offset + 10)
    const checksum = zip.readUInt32LE(offset + 16)
    const compressedSize = zip.readUInt32LE(offset + 20)
    const uncompressedSize = zip.readUInt32LE(offset + 24)
    const nameLength = zip.readUInt16LE(offset + 28)
    const extraLength = zip.readUInt16LE(offset + 30)
    const commentLength = zip.readUInt16LE(offset + 32)
    const localOffset = zip.readUInt32LE(offset + 42)
    const name = zip.subarray(offset + 46, offset + 46 + nameLength).toString('utf8')
    assert.equal(flags & 1, 0, `${name} must not be encrypted`)
    assert.equal(zip.readUInt32LE(localOffset), 0x04034b50, `${name} must have a valid local ZIP header`)
    const localNameLength = zip.readUInt16LE(localOffset + 26)
    const localExtraLength = zip.readUInt16LE(localOffset + 28)
    const localName = zip.subarray(localOffset + 30, localOffset + 30 + localNameLength).toString('utf8')
    assert.equal(localName, name, 'Local and central ZIP filenames must agree')
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength
    assert.ok(dataOffset + compressedSize <= directoryOffset, `${name} must contain its complete payload`)
    const compressed = zip.subarray(dataOffset, dataOffset + compressedSize)
    const contents = method === 0 ? compressed : method === 8 ? inflateRawSync(compressed) : null
    assert.ok(contents, `${name} must use a supported ZIP compression method`)
    assert.equal(contents.length, uncompressedSize, `${name} must have the declared SVG size`)
    assert.equal(crc32(contents), checksum, `${name} must pass its ZIP integrity checksum`)
    entries.push({ name, contents })
    offset += 46 + nameLength + extraLength + commentLength
  }

  assert.equal(offset, endOffset, 'ZIP must contain exactly the declared central directory entries')
  return entries
}

let browser
let serverProcess
let downloadDirectory

try {
  downloadDirectory = await mkdtemp(join(tmpdir(), 'gallery-selected-artworks-zip-'))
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
  const context = await browser.newContext({
    acceptDownloads: true,
    ignoreHTTPSErrors: true,
    viewport: { width: 1280, height: 900 },
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  const runtimeErrors = []
  const serverErrors = []
  const downloads = []
  page.on('console', message => {
    if (message.type() === 'error') runtimeErrors.push(message.text())
  })
  page.on('pageerror', error => runtimeErrors.push(error.message))
  page.on('response', response => {
    if (response.status() >= 500) serverErrors.push(`${response.status()} ${response.url()}`)
  })
  page.on('download', download => downloads.push(download))

  await page.goto(appUrl, { waitUntil: 'domcontentloaded' })
  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '作品集', exact: true }).click()
  await page.waitForURL(/#\/works(?:\?|$)/)
  await expect(page.getByRole('heading', { name: '作品集' })).toBeVisible()
  await expect(page.getByTestId('original-work-select')).toHaveCount(16)
  const selectedCheckboxes = page.locator('[data-testid="original-work-select"]:checked')
  const selectionActions = page.getByRole('group', { name: '下载作品原图' })
  const clearSelectionButton = page.getByRole('button', { name: '清除原图选择', exact: true })
  const categories = page.getByRole('group', { name: '作品分类' })
  await expect(selectedCheckboxes).toHaveCount(0)
  const downloadButton = page.getByTestId('selected-artworks-zip-download')
  await expect(downloadButton).toBeEnabled()
  await downloadButton.click()
  await expect(page.locator('[role="status"], [role="alert"]').filter({ hasText: '请先勾选至少一幅作品，再下载原图 ZIP。' })).toBeVisible()
  await delay(750)
  assert.equal(downloads.length, 0, 'An empty selection must show feedback without starting any download')

  const originals = []
  for (const sample of samples) {
    const card = page.locator(`.wall-item[data-testid="work-card-${sample.id}"]`)
    const svg = card.locator('svg.work-art')
    await expect(svg).toHaveCount(1)
    const source = await svg.evaluate(element => new XMLSerializer().serializeToString(element.cloneNode(true)))
    const element = await svg.elementHandle()
    assert.ok(element, 'Each selected artwork must have a readable source SVG element')
    originals.push({ ...sample, source, element })
    const checkbox = card.getByTestId('original-work-select')
    await checkbox.check()
    await expect(checkbox).toBeChecked()
  }
  await expect(selectedCheckboxes).toHaveCount(samples.length)
  await expect(page.locator('.wall-item[data-testid="work-card-star-postman"]').getByTestId('original-work-select')).not.toBeChecked()
  await categories.getByRole('button', { name: '场景', exact: true }).click()
  await expect(page.locator('.wall-item[data-testid="work-card-sakura-dream"]')).toHaveCount(0)
  await expect(page.locator('.wall-item[data-testid="work-card-cloud-tea"]').getByTestId('original-work-select')).toBeChecked()
  await expect(selectedCheckboxes).toHaveCount(1)
  await expect(selectionActions).toContainText('已选 2 幅原图')
  for (const original of originals) {
    original.sourceBeforeDownload = await original.element.evaluate(element => new XMLSerializer().serializeToString(element.cloneNode(true)))
  }

  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 15_000 }),
    downloadButton.click(),
  ])
  assert.equal(download.suggestedFilename(), '选中作品原图.zip', 'Download must have a recognizable ZIP filename')
  const downloadPath = join(downloadDirectory, 'selected-artworks.zip')
  await download.saveAs(downloadPath)
  assert.equal(await download.failure(), null, 'The ZIP download must complete successfully')
  const entries = readZipEntries(await readFile(downloadPath))
  assert.equal(entries.length, originals.length, 'ZIP must contain exactly the selected artworks and no extras')
  assert.deepEqual(entries.map(entry => entry.name), originals.map(original => original.name), 'ZIP filenames must identify each selected artwork')

  for (const [index, original] of originals.entries()) {
    const entry = entries[index]
    assert.deepEqual(entry.contents, Buffer.from(original.source, 'utf8'), `${entry.name} must preserve the original WorkArt SVG byte-for-byte`)
    const validation = await page.evaluate(async (source) => {
      const document = new DOMParser().parseFromString(source, 'image/svg+xml')
      const svg = document.documentElement
      const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml' }))
      try {
        const image = new Image()
        image.src = url
        await image.decode()
        return {
          parseErrors: document.getElementsByTagNameNS('*', 'parsererror').length,
          root: svg.localName,
          namespace: svg.namespaceURI,
          viewBox: svg.getAttribute('viewBox'),
          shapes: svg.querySelectorAll('path, rect, circle, ellipse, polygon, polyline, line').length,
          width: image.naturalWidth,
          height: image.naturalHeight,
        }
      } finally {
        URL.revokeObjectURL(url)
      }
    }, entry.contents.toString('utf8'))
    assert.equal(validation.parseErrors, 0, `${entry.name} must parse as valid SVG XML`)
    assert.equal(validation.root, 'svg')
    assert.equal(validation.namespace, 'http://www.w3.org/2000/svg')
    assert.equal(validation.viewBox, '0 0 300 240')
    assert.ok(validation.shapes > 0, `${entry.name} must contain real artwork rather than an empty SVG`)
    assert.equal(validation.width, 300, `${entry.name} must decode at its original width`)
    assert.equal(validation.height, 240, `${entry.name} must decode at its original height`)
    const currentSource = await original.element.evaluate(element => new XMLSerializer().serializeToString(element.cloneNode(true)))
    assert.equal(currentSource, original.sourceBeforeDownload, 'Export must not alter the original artwork SVG elements')
    await original.element.dispose()
  }

  await expect(page.getByRole('status').filter({ hasText: '已开始下载 2 个 SVG 原图。' })).toBeVisible()
  await categories.getByRole('button', { name: '全部', exact: true }).click()
  await expect(page.getByTestId('original-work-select')).toHaveCount(16)
  await expect(selectedCheckboxes).toHaveCount(samples.length)
  for (const sample of samples) {
    await expect(page.locator(`.wall-item[data-testid="work-card-${sample.id}"]`).getByTestId('original-work-select')).toBeChecked()
  }

  await clearSelectionButton.click()
  await expect(selectedCheckboxes).toHaveCount(0)
  await expect(selectionActions).toContainText('已选 0 幅原图')
  await expect(clearSelectionButton).toHaveCount(0)
  await expect(page.getByRole('status')).toHaveText('尚未选择作品，请勾选卡片上的“原图”选项。')
  await downloadButton.click()
  await expect(page.getByRole('status')).toHaveText('请先勾选至少一幅作品，再下载原图 ZIP。')
  await delay(750)
  assert.equal(downloads.length, 1, 'Clearing the selection must prevent any further download')

  const unreadableCard = page.locator('.wall-item[data-testid="work-card-star-postman"]')
  const unreadableSvg = unreadableCard.locator('svg.work-art')
  const removedSvg = await unreadableSvg.evaluateHandle(element => {
    const parent = element.parentNode
    const nextSibling = element.nextSibling
    element.remove()
    return { element, parent, nextSibling }
  })
  try {
    await expect(unreadableSvg).toHaveCount(0)
    const unreadableCheckbox = unreadableCard.getByTestId('original-work-select')
    await expect(unreadableCheckbox).not.toBeChecked()
    await unreadableCheckbox.click()
    await expect(unreadableCheckbox).not.toBeChecked()
    await expect(page.getByRole('alert')).toHaveText('无法读取“星星邮差”的原始 SVG，请重新尝试。')
    await expect(page.getByRole('alert')).toBeVisible()
    await expect(selectedCheckboxes).toHaveCount(0)
    await expect(selectionActions).toContainText('已选 0 幅原图')
    await delay(750)
    assert.equal(downloads.length, 1, 'An unreadable original must show feedback without starting a download')
  } finally {
    await removedSvg.evaluate(({ element, parent, nextSibling }) => parent.insertBefore(element, nextSibling))
    await removedSvg.dispose()
  }
  await expect(unreadableSvg).toHaveCount(1)
  await page.waitForLoadState('load')
  assert.equal(downloads.length, 1, 'Only the requested selected-artwork ZIP may be downloaded')
  assert.deepEqual(runtimeErrors, [], 'The original ZIP flow must not produce console errors or uncaught page errors')
  assert.deepEqual(serverErrors, [], 'The original ZIP flow must not produce HTTP 5xx responses')
  await context.close()
  console.log('作品集原图 ZIP 冒烟检查通过：空选择提示、跨分类保留选择并下载、清除选择、原图不可读反馈、准确的 ZIP 成员、可识别的文件名、原始 SVG 字节未改动、图像解码，以及无浏览器错误和 HTTP 5xx 响应均已验证。')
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
