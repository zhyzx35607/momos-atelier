import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { join } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const examplePath = fileURLToPath(new URL('../public/artwork-delivery-example.svg', import.meta.url))
const exampleBytes = await readFile(examplePath)
const briefId = 'commission-delivery-smoke'
const changeNote = 'Please brighten the window lights before final approval.'

function suppliedAppUrl() {
  const argumentIndex = process.argv.indexOf('--base-url')
  return process.env.DELIVERY_GALLERY_BASE_URL || (argumentIndex >= 0 ? process.argv[argumentIndex + 1] : '')
}

function appUrl(supplied = '') {
  const port = process.env.DELIVERY_GALLERY_SMOKE_PORT || '4175'
  const url = new URL(supplied || `http://127.0.0.1:${port}/momos-atelier/`)
  const path = url.pathname.replace(/\/+$/, '')
  if (!path.endsWith('/momos-atelier')) url.pathname = `${path}/momos-atelier/`.replace(/^\/+/, '/')
  else url.pathname = `${path}/`
  return url.toString()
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

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke-delivery-gallery.mjs [--base-url <本地服务地址>]')
  process.exit(0)
}

const supplied = suppliedAppUrl()
const baseUrl = appUrl(supplied)
const server = supplied ? null : spawn(process.execPath, [
  join(root, 'node_modules/vite/bin/vite.js'),
  '--host', '127.0.0.1',
  '--port', process.env.DELIVERY_GALLERY_SMOKE_PORT || '4175',
  '--strictPort',
  '--bypass-lock',
], { cwd: root, stdio: 'inherit' })
let browser

try {
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  })
  const deadline = Date.now() + 30_000
  let ready = false
  while (Date.now() < deadline) {
    if (server && server.exitCode !== null) throw new Error(`Vite exited with code ${server.exitCode}`)
    try {
      const response = await fetch(baseUrl)
      if (response.ok) {
        ready = true
        break
      }
    } catch { /* Vite is still starting. */ }
    await delay(250)
  }
  assert.equal(ready, true, `The booted app is reachable at ${baseUrl}`)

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
  await page.goto(`${baseUrl}#/commission-inbox`)
  await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
  await page.getByTestId('inbox-filter-accepted').click()
  await page.getByTestId(`delivery-editor-${briefId}`).click()
  await page.getByTestId('delivery-editor').waitFor({ state: 'visible' })

  await page.goto(`${baseUrl}#/delivery-editor/${briefId}`)

  await page.getByTestId('delivery-upload-input').setInputFiles(examplePath)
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

  await page.goto(`${baseUrl}#/delivery-editor/${briefId}`)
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

  const feedbackNote = page.getByTestId('delivery-feedback-note')
  await feedbackNote.fill(changeNote)
  await page.getByTestId('delivery-feedback-changes').click()
  await expectFeedbackSubmission(page, 0, 'Changes requested', changeNote)

  await page.goto(`${baseUrl}#/commission-inbox`)
  await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
  await page.getByTestId('inbox-filter-accepted').click()
  const creatorFeedback = page.getByTestId(`delivery-feedback-summary-${briefId}`)
  await creatorFeedback.waitFor({ state: 'visible' })
  await expectCreatorFeedback(creatorFeedback, 'Changes requested', changeNote)

  await page.goto(`${baseUrl}#/delivery/${briefId}`)
  await page.getByTestId('delivery-gallery').waitFor({ state: 'visible' })
  await page.getByTestId('delivery-feedback-note').fill('')
  await page.getByTestId('delivery-feedback-approve').click()
  await expectFeedbackSubmission(page, 1, 'Approved', 'No additional note was provided.')

  await page.goto(`${baseUrl}#/commission-inbox`)
  await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
  await page.getByTestId('inbox-filter-accepted').click()
  const acceptedFeedback = page.getByTestId(`delivery-feedback-summary-${briefId}`)
  await acceptedFeedback.waitFor({ state: 'visible' })
  await expectCreatorFeedback(acceptedFeedback, 'Delivery approved', 'The client approved the finished artwork.')

  await page.goto(`${baseUrl}#/delivery/${briefId}`)
  await page.getByTestId('delivery-gallery').waitFor({ state: 'visible' })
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
  process.stdout.write('Delivery gallery smoke passed. It published the gallery, recorded client changes and approval, and showed both outcomes in the creator inbox.\n')
} finally {
  await browser?.close()
  if (server?.exitCode === null) {
    server.kill('SIGTERM')
    await Promise.race([new Promise((resolve) => server.once('exit', resolve)), delay(5_000)])
    if (server.exitCode === null) server.kill('SIGKILL')
  }
}

async function expectFeedbackSubmission(page, index, status, content) {
  const entry = page.getByTestId(`delivery-feedback-submission-${index}`)
  await entry.waitFor({ state: 'visible' })
  assert.match(await entry.getByTestId(`delivery-feedback-submission-status-${index}`).innerText(), new RegExp(status))
  assert.equal((await entry.getByTestId(`delivery-feedback-submission-content-${index}`).innerText()).trim(), content)
}

async function expectCreatorFeedback(summary, status, content) {
  assert.match(await summary.getByTestId(`delivery-feedback-status-${briefId}`).innerText(), new RegExp(status))
  assert.equal((await summary.getByTestId(`delivery-feedback-content-${briefId}`).innerText()).trim(), content)
  assert.ok(await summary.getByTestId(`delivery-feedback-submitted-at-${briefId}`).getAttribute('datetime'))
}
