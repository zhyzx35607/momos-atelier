import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const examplePath = join(root, 'public/artwork-review-example.svg')
const exampleBytes = await readFile(examplePath)
const port = Number(process.env.ARTWORK_EXPORT_SMOKE_PORT || 4192)
const baseUrl = `http://127.0.0.1:${port}/momos-atelier/`
const scratch = await mkdtemp(join(tmpdir(), 'artwork-export-smoke-'))
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], {
  cwd: root,
  stdio: 'inherit',
})
let browser

async function transparentPngFixture(page) {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const context = canvas.getContext('2d')
    context.fillStyle = '#f09ab4'
    context.beginPath()
    context.arc(160, 88, 56, 0, Math.PI * 2)
    context.fill()
    context.fillStyle = '#49715c'
    context.fillRect(122, 133, 76, 11)
    return canvas.toDataURL('image/png')
  })
  return { dataUrl, bytes: Buffer.from(dataUrl.split(',')[1], 'base64') }
}

async function orientationJpegFixture(page) {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 400
    canvas.height = 200
    const context = canvas.getContext('2d')
    context.fillStyle = '#e84f67'
    context.fillRect(0, 0, 200, 200)
    context.fillStyle = '#3989b8'
    context.fillRect(200, 0, 200, 200)
    return canvas.toDataURL('image/jpeg', 0.95).split(',')[1]
  })
  const jpeg = Buffer.from(base64, 'base64')
  const exif = Buffer.concat([
    Buffer.from('Exif\0\0'),
    Buffer.from([0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0]),
  ])
  const length = Buffer.alloc(2)
  length.writeUInt16BE(exif.length + 2)
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1]), length, exif])
  const bytes = Buffer.concat([jpeg.subarray(0, 2), app1, jpeg.subarray(2)])
  return { bytes, dataUrl: `data:image/jpeg;base64,${bytes.toString('base64')}` }
}

async function waitForServer() {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`Vite exited with code ${server.exitCode}`)
    try {
      const response = await fetch(baseUrl)
      if (response.ok) return
    } catch { /* The server is still starting. */ }
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  throw new Error('Vite did not start within 30 seconds.')
}

async function setSelectByText(locator, fragment) {
  const value = await locator.evaluate((select, text) => {
    const normalize = value => value.toLowerCase().replace(/[^a-z0-9]/g, '')
    const option = [...select.options].find(item => normalize(item.textContent).includes(normalize(text)))
    if (!option) throw new Error(`No option contains "${text}".`)
    select.value = option.value
    select.dispatchEvent(new Event('input', { bubbles: true }))
    select.dispatchEvent(new Event('change', { bubbles: true }))
    return option.value
  }, fragment)
  return value
}

async function setMaximum(locator) {
  await locator.evaluate(element => {
    element.value = element.max
    element.dispatchEvent(new Event('input', { bubbles: true }))
    element.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

async function configureTextWatermark(page) {
  await setSelectByText(page.getByTestId('watermark-kind'), 'text')
  await page.getByTestId('watermark-text').fill('MOMO PREVIEW')
  await setMaximum(page.getByTestId('watermark-opacity'))
  await setSelectByText(page.getByTestId('watermark-placement'), 'bottom right')
  await page.getByTestId('watermark-padding').fill('24')
}

async function previewSize(page) {
  return page.getByTestId('artwork-export-preview').evaluate(element => {
    const visual = element.matches('canvas, img') ? element : element.querySelector('canvas, img')
    if (visual instanceof HTMLCanvasElement) return { width: visual.width, height: visual.height }
    if (visual instanceof HTMLImageElement && visual.naturalWidth) return { width: visual.naturalWidth, height: visual.naturalHeight }
    return { width: 0, height: 0 }
  })
}

async function inspectExport(page, bytes, sourceDataUrl) {
  const encoded = Buffer.from(bytes).toString('base64')
  return page.evaluate(async ({ encoded, sourceDataUrl }) => {
    const base64Bytes = value => Uint8Array.from(atob(value), character => character.charCodeAt(0))
    const output = await createImageBitmap(new Blob([base64Bytes(encoded)]))
    const source = document.querySelector('img[data-testid="artwork-original"]')
    if (!source || source.getAttribute('src') !== sourceDataUrl) throw new Error('The displayed original does not match the uploaded file.')
    await source.decode()
    const canvas = document.createElement('canvas')
    canvas.width = output.width
    canvas.height = output.height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context.drawImage(output, 0, 0)
    const exportedPixels = context.getImageData(0, 0, output.width, output.height).data
    context.clearRect(0, 0, output.width, output.height)
    context.drawImage(source, 0, 0, output.width, output.height)
    const sourcePixels = context.getImageData(0, 0, output.width, output.height).data
    let watermarkPixels = 0
    let transparentPixels = 0
    let opaquePixels = 0
    for (let offset = 0; offset < exportedPixels.length; offset += 4) {
      const difference = Math.abs(exportedPixels[offset] - sourcePixels[offset])
        + Math.abs(exportedPixels[offset + 1] - sourcePixels[offset + 1])
        + Math.abs(exportedPixels[offset + 2] - sourcePixels[offset + 2])
      if (difference > 90) watermarkPixels += 1
      if (exportedPixels[offset + 3] < 10) transparentPixels += 1
      if (exportedPixels[offset + 3] > 245) opaquePixels += 1
    }
    output.close()
    return { width: canvas.width, height: canvas.height, watermarkPixels, transparentPixels, opaquePixels }
  }, { encoded, sourceDataUrl })
}

async function readDownload(page, testId, destination) {
  const downloaded = page.waitForEvent('download')
  await page.getByTestId(testId).click()
  const file = await downloaded
  await file.saveAs(destination)
  return { path: destination, name: file.suggestedFilename(), bytes: await readFile(destination) }
}

function launchContext(profile) {
  return chromium.launchPersistentContext(join(scratch, profile), {
    acceptDownloads: true,
    downloadsPath: join(scratch, `${profile}-downloads`),
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  })
}

try {
  await waitForServer()
  browser = await launchContext('svg-profile')
  const page = await browser.newPage()
  await page.goto(`${baseUrl}#/artwork-export`)
  await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
  await page.getByTestId('artwork-source-input').setInputFiles(examplePath)
  await page.waitForFunction(() => Boolean(JSON.parse(localStorage.getItem('momo-artwork-review') || '{}').image?.dataUrl))
  const originalDataUrl = await page.evaluate(() => JSON.parse(localStorage.getItem('momo-artwork-review')).image.dataUrl)
  assert.equal(Buffer.from(originalDataUrl.split(',')[1], 'base64').compare(exampleBytes), 0, 'the uploaded review art retains its original SVG bytes')

  await page.goto(`${baseUrl}#/artwork-export`)
  const original = page.getByTestId('artwork-original')
  await original.waitFor()
  assert.equal(await original.getAttribute('alt').then(value => /artwork-review-example\.svg/i.test(value)), true)
  const preview = page.getByTestId('artwork-export-preview')
  await preview.waitFor()
  await configureTextWatermark(page)
  await page.getByTestId('export-width').fill('600')
  await page.getByTestId('export-height').fill('400')
  await setSelectByText(page.getByTestId('export-preset'), 'client preview')
  await page.getByTestId('export-width').fill('600')
  await page.getByTestId('export-height').fill('400')
  await setSelectByText(page.getByTestId('export-format'), 'jpeg')
  const fileSize = page.getByTestId('export-file-size')
  await page.waitForFunction(() => Boolean(document.querySelector('[data-testid="export-file-size"]')?.textContent.trim()))
  assert.ok((await fileSize.textContent()).trim(), 'the live export preview shows an estimated or actual file size')
  await page.waitForFunction(() => {
    const element = document.querySelector('[data-testid="artwork-export-preview"]')
    const visual = element?.matches('canvas, img') ? element : element?.querySelector('canvas, img')
    const width = visual instanceof HTMLCanvasElement ? visual.width : visual?.naturalWidth
    return width === 585 || width === 586 || width === 600
  })
  const jpegSize = await previewSize(page)
  assert.ok(jpegSize.width > 0 && jpegSize.height > 0, 'JPEG live preview has dimensions')
  assert.ok(jpegSize.width <= 600 && jpegSize.height <= 400, 'JPEG preview respects editable pixel bounds')
  assert.ok(Math.abs(jpegSize.width / jpegSize.height - 1200 / 820) < 0.02, 'JPEG preview keeps the source aspect ratio')
  const jpeg = await readDownload(page, 'export-download', join(scratch, 'client-preview.jpg'))
  assert.match(jpeg.name, /\.jpe?g$/i)
  const jpegPixels = await inspectExport(page, jpeg.bytes, originalDataUrl)
  assert.ok(jpegPixels.watermarkPixels > 80, `JPEG has visible watermark pixels (${jpegPixels.watermarkPixels})`)

  await page.getByTestId('export-save-asset').click()
  const gallery = page.getByTestId('delivery-gallery')
  await gallery.waitFor()
  const assetChoices = gallery.getByTestId('delivery-select-asset')
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="delivery-select-asset"]').length >= 1)
  assert.ok(await assetChoices.count() >= 1, 'the JPEG derivative appears as a separate project asset')
  const selection = assetChoices.last()
  const isSelected = () => selection.evaluate(element => element.checked === true || element.getAttribute('aria-pressed') === 'true' || element.getAttribute('aria-selected') === 'true')
  if (await isSelected()) await selection.click()
  assert.equal(await isSelected(), false, 'the derivative can be removed from the delivery gallery')
  await selection.click()
  const selected = await isSelected()
  assert.ok(selected, 'a derivative can be selected in the delivery gallery')

  const storedSvg = await page.evaluate(() => JSON.parse(localStorage.getItem('momo-artwork-review')).image.dataUrl)
  assert.equal(storedSvg, originalDataUrl, 'saving a JPEG derivative leaves the original project artwork bytes unchanged')
  assert.equal((await readFile(examplePath)).compare(exampleBytes), 0, 'the repository-owned original SVG file bytes are unchanged')
  const smokeBriefId = 'commission-artwork-export-smoke'
  await page.evaluate(briefId => {
    const board = JSON.parse(localStorage.getItem('momo-artwork-review'))
    board.briefId = briefId
    localStorage.setItem('momo-artwork-review', JSON.stringify(board))
    localStorage.setItem('momo-commission-briefs-v1', JSON.stringify([{
      id: briefId,
      clientName: 'Artwork Export Smoke',
      email: '',
      idea: 'Verify a selected watermarked artwork preview in the client delivery gallery.',
      artworkType: 'character',
      size: 'small',
      usage: 'personal',
      deadline: 'standard',
      status: 'accepted',
    }]))
  }, smokeBriefId)
  await page.reload()
  await page.goto(`${baseUrl}#/client-portal/${smokeBriefId}`)
  const clientGallery = page.getByTestId('delivery-gallery')
  await clientGallery.waitFor()
  assert.equal(await clientGallery.getByTestId('delivery-asset').count(), 1, 'the selected derivative appears in the client portal delivery gallery')
  assert.match(await clientGallery.textContent(), /artwork-review-example-client-preview\.jpg/i)

  await browser.close()
  browser = await launchContext('png-profile')
  const pngPage = await browser.newPage()
  await pngPage.goto(`${baseUrl}#/artwork-export`)
  await pngPage.getByLabel(/语言|Language|言語/).selectOption('en-US')
  const { bytes: transparentBytes } = await transparentPngFixture(pngPage)
  await pngPage.getByTestId('artwork-source-input').setInputFiles({ name: 'transparent-study.png', mimeType: 'image/png', buffer: transparentBytes })
  await pngPage.waitForFunction(() => Boolean(JSON.parse(localStorage.getItem('momo-artwork-review') || '{}').image?.dataUrl))
  const transparentDataUrl = await pngPage.evaluate(() => JSON.parse(localStorage.getItem('momo-artwork-review')).image.dataUrl)
  assert.equal(Buffer.from(transparentDataUrl.split(',')[1], 'base64').compare(transparentBytes), 0, 'the transparent source PNG bytes are preserved before export')
  await pngPage.getByTestId('artwork-original').waitFor()
  await configureTextWatermark(pngPage)
  await pngPage.getByTestId('export-width').fill('320')
  await pngPage.getByTestId('export-height').fill('180')
  await setSelectByText(pngPage.getByTestId('export-format'), 'png')
  await pngPage.waitForFunction(() => {
    const preview = document.querySelector('[data-testid="artwork-export-preview"]')
    const visual = preview?.matches('canvas, img') ? preview : preview?.querySelector('canvas, img')
    return visual instanceof HTMLCanvasElement && visual.width === 320 && visual.height === 180
  })
  const png = await readDownload(pngPage, 'export-download', join(scratch, 'transparent-preview.png'))
  assert.match(png.name, /\.png$/i)
  const pngPixels = await inspectExport(pngPage, png.bytes, transparentDataUrl)
  assert.equal(pngPixels.width, 320)
  assert.equal(pngPixels.height, 180)
  assert.ok(pngPixels.transparentPixels > 0 && pngPixels.opaquePixels > 0, 'PNG keeps transparent and painted pixels')
  assert.ok(pngPixels.watermarkPixels > 80, `transparent PNG has visible watermark pixels (${pngPixels.watermarkPixels})`)

  await pngPage.getByTestId('export-save-asset').click()
  const pngAssets = pngPage.getByTestId('delivery-gallery').getByTestId('delivery-select-asset')
  await pngPage.waitForFunction(() => document.querySelectorAll('[data-testid="delivery-select-asset"]').length >= 1)
  assert.equal(await pngAssets.count(), 1, 'the transparent PNG derivative is stored as a separate project asset')
  const storedPng = await pngPage.evaluate(() => JSON.parse(localStorage.getItem('momo-artwork-review')).image.dataUrl)
  assert.equal(storedPng, transparentDataUrl, 'exporting a transparent PNG leaves its original project artwork bytes unchanged')

  const { bytes: orientationBytes, dataUrl: orientationDataUrl } = await orientationJpegFixture(pngPage)
  await pngPage.getByTestId('artwork-source-input').setInputFiles({ name: 'orientation-6.jpg', mimeType: 'image/jpeg', buffer: orientationBytes })
  await pngPage.waitForFunction(() => Boolean(JSON.parse(localStorage.getItem('momo-artwork-review') || '{}').image?.name === 'orientation-6.jpg'))
  const orientedOriginal = pngPage.getByTestId('artwork-original')
  await orientedOriginal.evaluate(image => image.decode())
  const sourceDimensions = await orientedOriginal.evaluate(image => ({ width: image.naturalWidth, height: image.naturalHeight }))
  assert.deepEqual(sourceDimensions, { width: 200, height: 400 }, 'EXIF orientation 6 swaps the decoded JPEG dimensions')
  const orientationData = await pngPage.evaluate(() => JSON.parse(localStorage.getItem('momo-artwork-review')).image.dataUrl)
  assert.equal(orientationData, orientationDataUrl, 'the orientation-tagged JPEG bytes remain intact in the project')
  await configureTextWatermark(pngPage)
  await pngPage.getByTestId('export-width').fill('180')
  await pngPage.getByTestId('export-height').fill('300')
  await setSelectByText(pngPage.getByTestId('export-format'), 'jpeg')
  await pngPage.waitForFunction(() => {
    const canvas = document.querySelector('[data-testid="artwork-export-preview"]')
    return canvas instanceof HTMLCanvasElement && canvas.width === 150 && canvas.height === 300
  })
  const orientedJpeg = await readDownload(pngPage, 'export-download', join(scratch, 'oriented-preview.jpg'))
  const orientedPixels = await inspectExport(pngPage, orientedJpeg.bytes, orientationDataUrl)
  assert.equal(orientedPixels.width, 150)
  assert.equal(orientedPixels.height, 300)
  assert.ok(Math.abs(orientedPixels.width / orientedPixels.height - 0.5) < 0.01, 'oriented output keeps the rotated source aspect ratio')
  assert.ok(orientedPixels.watermarkPixels > 40, 'the orientation-aware JPEG retains visible watermark pixels')
  assert.equal(await pngPage.evaluate(() => JSON.parse(localStorage.getItem('momo-artwork-review')).image.dataUrl), orientationDataUrl, 'export leaves the orientation-tagged original unchanged')

  await setSelectByText(pngPage.getByTestId('watermark-kind'), 'logo')
  await pngPage.getByTestId('watermark-logo-input').setInputFiles({ name: 'transparent-logo.png', mimeType: 'image/png', buffer: transparentBytes })
  await pngPage.getByText('transparent-logo.png').waitFor()
  const logoJpeg = await readDownload(pngPage, 'export-download', join(scratch, 'orientation-logo-preview.jpg'))
  const logoPixels = await inspectExport(pngPage, logoJpeg.bytes, orientationDataUrl)
  assert.ok(logoPixels.watermarkPixels > 40, 'an uploaded transparent PNG logo appears in the JPEG export')

  await pngPage.setViewportSize({ width: 375, height: 812 })
  const mobilePreview = pngPage.getByTestId('artwork-export-preview')
  await mobilePreview.scrollIntoViewIfNeeded()
  const mobileBox = await mobilePreview.boundingBox()
  const mobilePage = await pngPage.evaluate(() => ({ width: window.innerWidth, scrollWidth: document.documentElement.scrollWidth }))
  assert.ok(mobileBox?.width > 0 && mobileBox.width <= 375, 'the export preview fits a mobile viewport')
  assert.ok(mobilePage.scrollWidth <= mobilePage.width, 'the exporter has no horizontal overflow at mobile width')

  console.log(`Artwork export smoke passed: JPEG ${jpegPixels.width}×${jpegPixels.height}, transparent PNG ${pngPixels.width}×${pngPixels.height}, EXIF-oriented JPEG ${orientedPixels.width}×${orientedPixels.height}; logo watermark, mobile layout, client gallery, and original bytes verified.`)
} finally {
  await browser?.close()
  if (server.exitCode === null) {
    server.kill('SIGTERM')
    await Promise.race([
      new Promise((resolve) => server.once('exit', resolve)),
      delay(5_000),
    ])
    if (server.exitCode === null) server.kill('SIGKILL')
  }
  await rm(scratch, { recursive: true, force: true })
}
