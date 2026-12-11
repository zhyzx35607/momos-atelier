import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const samples = ['landscape', 'portrait', 'transparent'].map((kind) => ({
  name: `watermarked-preview-${kind}.svg`,
  path: join(root, `public/watermarked-preview-${kind}.svg`),
}))
const help = `检查批量水印预览图的真实浏览器流程。

用法：node scripts/smoke-watermarked-previews.mjs [--help] [--base-url URL]

默认会启动本地 Vite 和 Chromium，先从作品集勾选一幅画并下载 ZIP，再进入“委托工作台 → 樱花旅人示例 → 交付编辑”，
上传横图、竖图和透明图，下载并解压 PNG/JPEG ZIP，检查尺寸、水印、透明像素和原图保留。
截图、下载包、解压图片与核对报告写入 docs/verification/watermarked-previews/。`

if (process.argv.includes('--help')) {
  process.stdout.write(help + '\n')
  process.exit(0)
}

function appBaseUrl() {
  const index = process.argv.indexOf('--base-url')
  const supplied = process.env.WATERMARKED_PREVIEW_BASE_URL || (index >= 0 ? process.argv[index + 1] : '')
  const base = new URL(supplied || 'http://127.0.0.1:4193/momos-atelier/')
  const path = base.pathname.replace(/\/+$/, '')
  base.pathname = path.endsWith('/momos-atelier') ? `${path}/` : `${path}/momos-atelier/`.replace(/^\/+/, '/')
  return base.toString()
}

function unzip(archive, destination) {
  const command = String.raw`import pathlib, sys, zipfile
archive, destination = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
destination.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(archive) as bundle:
    bad = bundle.testzip()
    if bad:
        raise SystemExit(f"ZIP CRC 校验失败：{bad}")
    names = bundle.namelist()
    if not names or any(not name.lower().endswith((".png", ".jpg", ".jpeg")) for name in names):
        raise SystemExit(f"ZIP 内容不完整：{names}")
    leaves = [pathlib.PurePosixPath(name).name for name in names]
    if len(leaves) != len(set(leaves)):
        raise SystemExit("ZIP 中存在重名图片")
    for name, leaf in zip(names, leaves):
        if not leaf or leaf in (".", ".."):
            raise SystemExit(f"ZIP 文件名不安全：{name}")
        (destination / leaf).write_bytes(bundle.read(name))
print("\n".join(leaves))`
  const output = execFileSync('python3', ['-c', command, archive, destination], { encoding: 'utf8' }).trim()
  return output ? output.split('\n') : []
}

async function download(page, testId, path) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testId).click()])
  assert.match(file.suggestedFilename(), /\.zip$/i, 'The export downloads a ZIP package')
  assert.match(file.suggestedFilename(), /预览/, 'The package name identifies preview images')
  await file.saveAs(path)
  return file.suggestedFilename()
}

async function inspectImage(page, bytes, sourceDataUrl, kind, expectedFormat, placement, expectedLongestEdge = 480) {
  const base64 = Buffer.from(bytes).toString('base64')
  return page.evaluate(async ({ base64, sourceDataUrl, kind, expectedFormat, placement, expectedLongestEdge }) => {
    const decode = async (url) => {
      const image = new Image()
      image.src = url
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d', { willReadFrequently: true })
      context.drawImage(image, 0, 0)
      return { canvas, context, pixels: context.getImageData(0, 0, canvas.width, canvas.height).data }
    }
    const outputBytes = Uint8Array.from(atob(base64), (value) => value.charCodeAt(0))
    const outputUrl = URL.createObjectURL(new Blob([outputBytes]))
    const output = await decode(outputUrl)
    URL.revokeObjectURL(outputUrl)
    const source = await decode(sourceDataUrl)
    const { width, height } = output.canvas
    if (Math.max(width, height) !== expectedLongestEdge) throw new Error(`${kind} 的最长边应为 ${expectedLongestEdge}，实际为 ${width}×${height}`)
    const expected = document.createElement('canvas')
    expected.width = width
    expected.height = height
    const expectedContext = expected.getContext('2d', { willReadFrequently: true })
    if (expectedFormat === 'image/jpeg') {
      expectedContext.fillStyle = '#ffffff'
      expectedContext.fillRect(0, 0, width, height)
    }
    expectedContext.drawImage(source.canvas, 0, 0, width, height)
    const sourcePixels = expectedContext.getImageData(0, 0, width, height).data
    const outputPixels = output.pixels
    const regions = {
      'top-left': [0, 0, Math.floor(width / 2), Math.floor(height / 2)],
      'top-right': [Math.floor(width / 2), 0, width, Math.floor(height / 2)],
      'bottom-left': [0, Math.floor(height / 2), Math.floor(width / 2), height],
      'bottom-right': [Math.floor(width / 2), Math.floor(height / 2), width, height],
    }
    const changedByCorner = Object.fromEntries(Object.entries(regions).map(([corner, [left, top, right, bottom]]) => {
      let changed = 0
      for (let y = top; y < bottom; y += 1) for (let x = left; x < right; x += 1) {
        const offset = (y * width + x) * 4
        const difference = Math.abs(outputPixels[offset] - sourcePixels[offset])
          + Math.abs(outputPixels[offset + 1] - sourcePixels[offset + 1])
          + Math.abs(outputPixels[offset + 2] - sourcePixels[offset + 2])
        if (difference > (expectedFormat === 'image/jpeg' ? 150 : 35)) changed += 1
      }
      return [corner, changed]
    }))
    const target = changedByCorner[placement]
    if (target < 20 || target < Math.max(...Object.entries(changedByCorner).filter(([corner]) => corner !== placement).map(([, count]) => count)) * 1.25) {
      throw new Error(`${kind} 的署名未清晰出现在${placement}：${JSON.stringify(changedByCorner)}`)
    }
    let transparent = 0
    let opaque = 0
    for (let offset = 3; offset < outputPixels.length; offset += 4) {
      if (outputPixels[offset] < 10) transparent += 1
      if (outputPixels[offset] > 245) opaque += 1
    }
    if (expectedFormat === 'image/png' && kind === 'transparent' && (!transparent || !opaque)) {
      throw new Error('透明 PNG 应同时保留透明像素和插画像素')
    }
    if (expectedFormat === 'image/jpeg' && transparent) throw new Error('JPEG 应以不透明白底输出')
    const cornerOffset = (12 * width + 12) * 4
    if (expectedFormat === 'image/jpeg' && kind === 'transparent' && Math.min(...outputPixels.slice(cornerOffset, cornerOffset + 3)) < 240) {
      throw new Error('透明图的 JPEG 左上角应铺白底')
    }
    return { width, height, transparent, opaque, changedByCorner }
  }, { base64, sourceDataUrl, kind, expectedFormat, placement, expectedLongestEdge })
}

async function waitForPreview(page) {
  await page.waitForFunction(() => {
    const canvas = document.querySelector('[data-testid="watermarked-preview-canvas"]')
    return canvas instanceof HTMLCanvasElement && canvas.width > 0 && canvas.height > 0 && !canvas.classList.contains('stale')
  })
}

const base = appBaseUrl()
const port = new URL(base).port || '80'
const supplied = Boolean(process.env.WATERMARKED_PREVIEW_BASE_URL || process.argv.includes('--base-url'))
const server = supplied ? null : spawn(process.execPath, [
  'node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', port, '--strictPort', '--bypass-lock',
], { cwd: root, stdio: 'inherit' })
const runId = new Date().toISOString().replace(/[:.]/g, '-').replace(/Z$/, 'Z')
const evidence = join(root, 'docs/verification/watermarked-previews', runId)
await mkdir(evidence, { recursive: true })
let browser
let passed = false

try {
  const deadline = Date.now() + 30_000
  let ready = false
  while (Date.now() < deadline) {
    if (server && server.exitCode !== null) throw new Error(`Vite exited with code ${server.exitCode}`)
    try {
      const response = await fetch(base)
      if (response.ok) { ready = true; break }
    } catch { /* Vite is still starting. */ }
    await delay(250)
  }
  assert.equal(ready, true, `应用可以从 ${base} 打开`)
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] })
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()

  await page.goto(`${base}#/works`)
  await page.getByTestId('preview-work-select').first().waitFor()
  const portfolioSource = await page.evaluate(() => {
    const svg = document.querySelector('[data-testid="work-card-sakura-dream"] svg')
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg.cloneNode(true)))}`
  })
  await page.getByTestId('preview-work-select').first().check()
  await page.getByTestId('works-preview-export').click()
  const portfolioDialog = page.getByTestId('watermarked-preview-dialog')
  await portfolioDialog.waitFor({ state: 'visible' })
  await page.getByTestId('preview-signature').fill('樱花梦境 · 客户预览')
  await page.getByTestId('preview-max-edge').fill('480')
  await waitForPreview(page)
  const portfolioSize = await page.getByTestId('watermarked-preview-canvas').evaluate((canvas) => ({ width: canvas.width, height: canvas.height }))
  assert.deepEqual(portfolioSize, { width: 300, height: 240 }, 'the selected portfolio artwork does not get enlarged')
  const portfolioZipPath = join(evidence, '作品集预览图.zip')
  await download(page, 'preview-zip-download', portfolioZipPath)
  const portfolioDirectory = join(evidence, 'portfolio')
  const portfolioNames = unzip(portfolioZipPath, portfolioDirectory)
  assert.equal(portfolioNames.length, 1, 'the portfolio selection creates a one-image ZIP')
  assert.match(portfolioNames[0], /樱花梦境.*预览\.png$/i, 'the portfolio image is marked as a preview')
  const portfolioDetails = {
    name: portfolioNames[0],
    ...await inspectImage(page, await readFile(join(portfolioDirectory, portfolioNames[0])), portfolioSource, '作品集', 'image/png', 'bottom-right', 300),
  }
  assert.equal(portfolioDetails.height, 240, 'the portfolio artwork keeps its original 5:4 layout')
  assert.equal(await page.evaluate(() => {
    const svg = document.querySelector('[data-testid="work-card-sakura-dream"] svg')
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg.cloneNode(true)))}`
  }), portfolioSource, 'exporting the portfolio preview leaves its source illustration unchanged')
  await page.getByTestId('preview-close').click()
  await page.getByTestId('works-project-files').click()
  await page.getByTestId('add-quote-example').click()
  const project = page.getByTestId('commission-inbox-item').filter({ hasText: '小满（示例客户）' })
  await project.getByTestId(/delivery-editor-/).click()

  await page.getByTestId('delivery-upload-input').setInputFiles(await Promise.all(samples.map(async (sample) => ({
    name: sample.name,
    mimeType: 'image/svg+xml',
    buffer: await readFile(sample.path),
  }))))
  const selections = page.getByTestId('delivery-file-select')
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="delivery-file-select"]').length === 3)
  for (let index = 0; index < await selections.count(); index += 1) {
    if (!(await selections.nth(index).isChecked())) await selections.nth(index).check()
  }
  await page.getByTestId('project-preview-export').click()
  const dialog = page.getByTestId('watermarked-preview-dialog')
  await dialog.waitFor({ state: 'visible' })

  const originalFiles = await page.evaluate(() => localStorage.getItem('momo-delivery-files-v1'))
  const originalDelivery = await page.evaluate(() => localStorage.getItem('momo-deliveries-v1'))
  const projectData = JSON.parse(originalFiles)
  const projectHash = await page.evaluate(() => location.hash)
  const projectId = decodeURIComponent(projectHash.match(/delivery-editor\/([^?]+)/)?.[1] || '')
  const storedFiles = projectData[projectId]
  assert.equal(storedFiles.length, 3, 'three uploaded original artworks are present in the project')
  for (const sample of samples) {
    const stored = storedFiles.find((file) => file.name === sample.name)
    assert.ok(stored, `the original ${sample.name} remains in the project`)
    assert.deepEqual(Buffer.from(stored.dataUrl.split(',')[1], 'base64'), await readFile(sample.path), `${sample.name} bytes remain unchanged`)
  }
  assert.equal(JSON.parse(originalDelivery)[projectId].deliverables.length, 3, 'all three selected project artworks remain selected for delivery')

  await page.getByTestId('preview-signature').fill('饿饿 · 客户预览')
  await page.getByTestId('preview-placement').selectOption('bottom-right')
  await page.getByTestId('preview-opacity').fill('55')
  await page.getByTestId('preview-max-edge').fill('480')
  await page.getByTestId('preview-format').selectOption('image/png')
  for (const sample of samples) {
    await page.getByTestId('preview-representative').selectOption({ label: sample.name })
    await waitForPreview(page)
    const dimensions = await page.getByTestId('watermarked-preview-canvas').evaluate((canvas) => ({ width: canvas.width, height: canvas.height }))
    assert.deepEqual(dimensions, sample.name.includes('landscape') ? { width: 480, height: 280 }
      : sample.name.includes('portrait') ? { width: 280, height: 480 }
        : { width: 480, height: 480 }, `${sample.name} live preview uses a proportional layout`)
  }
  await page.getByTestId('preview-representative').selectOption({ label: samples[0].name })
  await waitForPreview(page)
  await dialog.screenshot({ path: join(evidence, 'watermarked-preview-dialog.png') })

  const pngZipPath = join(evidence, '作品预览图-PNG.zip')
  await download(page, 'preview-zip-download', pngZipPath)
  const pngDirectory = join(evidence, 'png')
  const pngNames = unzip(pngZipPath, pngDirectory)
  assert.equal(pngNames.length, 3, 'PNG ZIP contains all three preview artworks')
  const pngDetails = []
  for (const sample of samples) {
    const name = pngNames.find((entry) => entry.includes(sample.name.replace('.svg', '')))
    assert.ok(name && /预览.*\.png$/i.test(name), `${sample.name} gets a preview PNG filename`)
    const source = storedFiles.find((file) => file.name === sample.name).dataUrl
    pngDetails.push({ name, ...(await inspectImage(page, await readFile(join(pngDirectory, name)), source, sample.name.split('-').at(-1).replace('.svg', ''), 'image/png', 'bottom-right')) })
  }

  await page.getByTestId('preview-format').selectOption('image/jpeg')
  await page.getByTestId('preview-placement').selectOption('top-left')
  await page.getByTestId('preview-representative').selectOption({ label: samples[2].name })
  await waitForPreview(page)
  const jpegPreview = await page.getByTestId('watermarked-preview-canvas').evaluate((canvas) => ({ width: canvas.width, height: canvas.height }))
  assert.deepEqual(jpegPreview, { width: 480, height: 480 }, 'JPEG preview keeps transparent square artwork dimensions')
  const jpegZipPath = join(evidence, '作品预览图-JPEG.zip')
  await download(page, 'preview-zip-download', jpegZipPath)
  const jpegDirectory = join(evidence, 'jpeg')
  const jpegNames = unzip(jpegZipPath, jpegDirectory)
  assert.equal(jpegNames.length, 3, 'JPEG ZIP contains all three preview artworks')
  const jpegDetails = []
  for (const sample of samples) {
    const name = jpegNames.find((entry) => entry.includes(sample.name.replace('.svg', '')))
    assert.ok(name && /预览.*\.jpe?g$/i.test(name), `${sample.name} gets a preview JPEG filename`)
    const source = storedFiles.find((file) => file.name === sample.name).dataUrl
    jpegDetails.push({ name, ...(await inspectImage(page, await readFile(join(jpegDirectory, name)), source, sample.name.split('-').at(-1).replace('.svg', ''), 'image/jpeg', 'top-left')) })
  }

  assert.equal(await page.evaluate(() => localStorage.getItem('momo-delivery-files-v1')), originalFiles, 'preview export does not modify any original project file bytes')
  assert.equal(await page.evaluate(() => localStorage.getItem('momo-deliveries-v1')), originalDelivery, 'preview export leaves the customer delivery selection unchanged')
  const report = {
    result: '通过',
    route: '作品集勾选并导出 → 委托工作台 → 樱花旅人示例委托 → 交付编辑上传并勾选 → 批量导出预览图',
    signature: '饿饿 · 客户预览',
    watermarkPlacement: { PNG: '右下角', JPEG: '左上角' },
    opacityPercent: 55,
    maxEdge: 480,
    portfolio: { archive: '作品集预览图.zip', signature: '樱花梦境 · 客户预览', files: [portfolioDetails], originalArtworkUnchanged: true },
    sourceFiles: [],
    png: { archive: '作品预览图-PNG.zip', files: pngDetails },
    jpeg: { archive: '作品预览图-JPEG.zip', files: jpegDetails },
    originalsUnchanged: true,
    selectedDeliveryUnchanged: true,
    screenshot: 'watermarked-preview-dialog.png',
  }
  report.sourceFiles = await Promise.all(samples.map(async ({ name, path }) => ({ name, bytes: (await readFile(path)).length })))
  await writeFile(join(evidence, '核对结果.json'), `${JSON.stringify(report, null, 2)}\n`)
  await writeFile(join(evidence, '核对结果.md'), `# 批量水印预览图浏览器核对\n\n- 结果：通过\n- 完成入口：${report.route}\n- 作品集导出：作品集预览图.zip，含 ${portfolioDetails.name}（${portfolioDetails.width} × ${portfolioDetails.height}）；原作品 SVG 保持不变\n- 项目批量署名：${report.signature}\n- PNG 位置：右下角；JPEG 位置：左上角\n- 透明度：55%；最长边：480 像素\n- 原始项目图片字节和客户交付选片：保持不变\n- 项目 PNG：${pngDetails.map((file) => `${file.name}（${file.width} × ${file.height}）`).join('、')}；压缩包：作品预览图-PNG.zip\n- 项目 JPEG：${jpegDetails.map((file) => `${file.name}（${file.width} × ${file.height}）`).join('、')}；压缩包：作品预览图-JPEG.zip\n- 浏览器截图：watermarked-preview-dialog.png\n`)
  passed = true
  await context.close()
  process.stdout.write(`批量预览图浏览器冒烟通过：横图、竖图、透明图的 PNG/JPEG ZIP 均已下载并解压，原图和客户选片保持不变。证据：${evidence}\n`)
} finally {
  await browser?.close()
  if (server?.exitCode === null) {
    server.kill('SIGTERM')
    await Promise.race([new Promise((resolve) => server.once('exit', resolve)), delay(5_000)])
    if (server.exitCode === null) server.kill('SIGKILL')
  }
  if (!passed) await rm(evidence, { recursive: true, force: true })
}
