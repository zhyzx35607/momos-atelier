import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { inflateRawSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const examplePath = fileURLToPath(new URL('../public/artwork-delivery-example.svg', import.meta.url))
const exampleBytes = await readFile(examplePath)
const briefId = 'commission-delivery-smoke'

function argument(name) {
  const index = process.argv.indexOf(name)
  return index < 0 ? '' : process.argv[index + 1] || ''
}

function appPath(baseUrl) {
  const url = new URL(baseUrl)
  const path = url.pathname.replace(/\/+$/, '')
  const mountPath = path.endsWith('/momos-atelier') ? path : `${path}/momos-atelier`
  return `${url.origin}${mountPath}/`
}

function readZipEntries(zip) {
  const endOffset = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  assert.notEqual(endOffset, -1, 'Download All must produce a valid ZIP archive')
  const entryCount = zip.readUInt16LE(endOffset + 10)
  let offset = zip.readUInt32LE(endOffset + 16)
  const entries = []

  for (let index = 0; index < entryCount; index += 1) {
    assert.equal(zip.readUInt32LE(offset), 0x02014b50, 'ZIP central directory entry is readable')
    const method = zip.readUInt16LE(offset + 10)
    const compressedSize = zip.readUInt32LE(offset + 20)
    const nameLength = zip.readUInt16LE(offset + 28)
    const extraLength = zip.readUInt16LE(offset + 30)
    const commentLength = zip.readUInt16LE(offset + 32)
    const localOffset = zip.readUInt32LE(offset + 42)
    const name = zip.subarray(offset + 46, offset + 46 + nameLength).toString('utf8')
    const localNameLength = zip.readUInt16LE(localOffset + 26)
    const localExtraLength = zip.readUInt16LE(localOffset + 28)
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength
    const compressed = zip.subarray(dataOffset, dataOffset + compressedSize)
    const contents = method === 0 ? compressed : method === 8 ? inflateRawSync(compressed) : null
    assert.ok(contents, `ZIP entry ${name} uses a supported compression method`)
    entries.push({ name, contents })
    offset += 46 + nameLength + extraLength + commentLength
  }

  return entries
}

const suppliedBaseUrl = argument('--base-url')
if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke-delivery-gallery.mjs --base-url <本地服务地址>')
  process.exit(0)
}
assert.ok(suppliedBaseUrl, '缺少必需参数 --base-url。用法：node scripts/smoke-delivery-gallery.mjs --base-url <本地服务地址>')

const appUrl = appPath(suppliedBaseUrl)
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--no-sandbox'],
})

try {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } })
  await context.addInitScript((id) => {
    const key = 'momo-commission-briefs-v1'
    const existing = JSON.parse(localStorage.getItem(key) || '[]')
    const brief = {
      id,
      clientName: 'Delivery smoke client',
      email: '',
      idea: 'A moonlit studio window illustration.',
      artworkType: 'Illustration',
      size: 'Square',
      usage: 'Personal',
      deadline: '',
      status: 'accepted',
      createdAt: new Date().toISOString(),
    }
    localStorage.setItem(key, JSON.stringify([brief, ...existing.filter((item) => item.id !== id)]))
  }, briefId)

  const page = await context.newPage()
  await page.goto(`${appUrl}#/commission-inbox`)
  await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
  await page.getByTestId('inbox-filter-accepted').click()
  await page.getByTestId(`delivery-editor-${briefId}`).click()
  await page.getByTestId('delivery-editor').waitFor({ state: 'visible' })

  await page.goto(`${appUrl}#/artwork-review`)
  await page.getByTestId('review-brief-link').selectOption(briefId)
  await page.getByTestId('artwork-upload-input').setInputFiles(examplePath)
  await page.getByTestId('artwork-image').waitFor({ state: 'visible' })

  await page.goto(`${appUrl}#/delivery-editor/${briefId}`)

  const fileSelect = page.getByTestId('delivery-file-select')
  await fileSelect.waitFor({ state: 'visible' })
  await fileSelect.check()
  await page.setViewportSize({ width: 390, height: 844 })
  const editorOverflows = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  assert.equal(editorOverflows, false, 'The editor fits a mobile viewport without horizontal scrolling')
  await page.setViewportSize({ width: 1440, height: 900 })

  await page.getByTestId('delivery-title').fill('Moonlit studio delivery')
  await page.getByTestId('delivery-note').fill('A finished illustration prepared for personal use.')
  await page.getByTestId('delivery-file-title').fill('Moonlit studio window')
  await page.getByTestId('delivery-file-note').fill('Personal use only. Please keep the artwork credit attached.')
  await page.getByTestId('delivery-preview').click()
  const preview = page.getByTestId('delivery-gallery')
  await preview.waitFor({ state: 'visible' })
  assert.match(await preview.innerText(), /Moonlit studio window/)
  assert.match(await preview.innerText(), /Personal use only/)

  await page.goto(`${appUrl}#/delivery-editor/${briefId}`)
  await page.getByTestId('delivery-publish').click()
  const shareLink = page.getByTestId('delivery-share-link')
  await shareLink.waitFor({ state: 'visible' })
  assert.match(await shareLink.inputValue(), /#\//, 'Publishing creates a client gallery link')
  await page.getByTestId('delivery-client-view').click()

  const gallery = page.getByTestId('delivery-gallery')
  await gallery.waitFor({ state: 'visible' })
  assert.match(await gallery.innerText(), /Moonlit studio delivery/)
  assert.match(await gallery.innerText(), /Moonlit studio window/)
  assert.match(await gallery.innerText(), /artwork-delivery-example\.svg/)
  assert.match(await gallery.innerText(), /Personal use only/)
  assert.match(await gallery.innerText(), /\d+(?:\.\d+)?\s?(?:B|KB|MB)/)
  assert.ok(await gallery.locator('img').count(), 'The client view includes an image preview')

  const individualDownload = page.getByTestId('delivery-item-download').first()
  const [originalDownload] = await Promise.all([
    page.waitForEvent('download'),
    individualDownload.click(),
  ])
  assert.equal(originalDownload.suggestedFilename(), 'artwork-delivery-example.svg')
  const downloadedOriginal = await readFile(await originalDownload.path())
  assert.deepEqual(downloadedOriginal, exampleBytes, 'Individual downloads preserve the uploaded original bytes')

  await page.setViewportSize({ width: 390, height: 844 })
  const pageOverflows = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  assert.equal(pageOverflows, false, 'The client gallery fits a mobile viewport without horizontal scrolling')

  const zipDownloadEvent = page.waitForEvent('download')
  await page.getByTestId('delivery-download-all').click()
  const zipDownload = await zipDownloadEvent
  const entries = readZipEntries(await readFile(await zipDownload.path()))
  assert.equal(entries.length, 1, 'Download All contains each selected deliverable')
  assert.deepEqual(entries[0].contents, exampleBytes, 'The ZIP contains the unchanged uploaded original')
  assert.match(entries[0].name, /artwork-delivery-example\.svg$/)

  await context.close()
  process.stdout.write('Delivery gallery smoke passed at desktop and mobile widths. Individual and ZIP downloads match the uploaded artwork.\n')
} finally {
  await browser.close()
}
