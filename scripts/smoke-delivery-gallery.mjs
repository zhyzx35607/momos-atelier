import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const examplePath = fileURLToPath(new URL('../public/artwork-delivery-example.svg', import.meta.url))
const exampleBytes = await readFile(examplePath)
const briefId = 'commission-delivery-smoke'
const changeNote = 'Please brighten the window lights before final approval.'
const approvalNote = 'The finished artwork looks good. I approve the final delivery.'

function suppliedAppUrl() {
  const argumentIndex = process.argv.indexOf('--base-url')
  return process.env.DELIVERY_GALLERY_BASE_URL || (argumentIndex >= 0 ? process.argv[argumentIndex + 1] : '')
}

function appUrl(supplied = '') {
  const url = new URL(supplied)
  const path = url.pathname.replace(/\/+$/, '')
  if (!path.endsWith('/momos-atelier')) url.pathname = `${path}/momos-atelier/`.replace(/^\/+/, '/')
  else url.pathname = `${path}/`
  return url.toString()
}

async function unusedPort() {
  const probe = createServer()
  await new Promise((resolveListen, reject) => {
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', resolveListen)
  })
  const { port } = probe.address()
  await new Promise((resolveClose, reject) => probe.close((error) => error ? reject(error) : resolveClose()))
  return port
}

async function waitFor(url, processes, label) {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    for (const [name, child] of Object.entries(processes)) {
      if (child && child.exitCode !== null) throw new Error(`${name} exited with code ${child.exitCode}`)
    }
    try {
      const response = await fetch(url)
      if (response.ok) return
    } catch { /* The service is still starting. */ }
    await delay(200)
  }
  throw new Error(`${label} did not become reachable at ${url}`)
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
  console.log('用法：node scripts/smoke-delivery-gallery.mjs [--base-url <应用地址>]\n默认启动 Vite 与临时交付 API；测试外部应用时设置 DELIVERY_GALLERY_API_URL。')
  process.exit(0)
}

const supplied = suppliedAppUrl()
await mkdir(join(root, '.tmp'), { recursive: true })
const runtimeDirectory = await mkdtemp(join(root, '.tmp', 'delivery-gallery-smoke-'))
const appPort = supplied ? null : await unusedPort()
const apiPort = process.env.DELIVERY_GALLERY_API_URL ? null : await unusedPort()
const baseUrl = appUrl(supplied || `http://127.0.0.1:${appPort}`)
const apiBaseUrl = process.env.DELIVERY_GALLERY_API_URL || `http://127.0.0.1:${apiPort}`
const apiProcess = apiPort ? spawn(process.execPath, [join(root, 'scripts/commission-approvals-api.mjs')], {
  cwd: root,
  env: {
    ...process.env,
    APPROVALS_API_HOST: '127.0.0.1',
    APPROVALS_API_PORT: String(apiPort),
    APPROVALS_DATA_FILE: join(runtimeDirectory, 'records.json'),
    APPROVALS_CORS_ORIGIN: new URL(baseUrl).origin,
  },
  stdio: 'inherit',
}) : null
const appProcess = supplied ? null : spawn(process.execPath, [
  join(root, 'node_modules/vite/bin/vite.js'),
  '--host', '127.0.0.1',
  '--port', String(appPort),
  '--strictPort',
  '--bypass-lock',
], {
  cwd: root,
  env: { ...process.env, VITE_COMMISSION_APPROVALS_API_URL: apiBaseUrl },
  stdio: 'inherit',
})
let browser

try {
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  })
  await waitFor(`${apiBaseUrl}/health`, { API: apiProcess }, 'API')
  await waitFor(baseUrl, { Vite: appProcess }, 'Vite')

  const creatorContext = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } })
  const clientContext = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } })
  await creatorContext.addInitScript((id) => {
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

  const creatorPage = await creatorContext.newPage()
  await creatorPage.goto(`${baseUrl}#/commission-inbox`)
  await creatorPage.getByLabel(/语言|Language|言語/).selectOption('en-US')
  await creatorPage.getByTestId('inbox-filter-accepted').click()
  await creatorPage.getByTestId(`delivery-editor-${briefId}`).click()
  await creatorPage.getByTestId('delivery-editor').waitFor({ state: 'visible' })

  await creatorPage.goto(`${baseUrl}#/delivery-editor/${briefId}`)

  await creatorPage.getByTestId('delivery-upload-input').setInputFiles(examplePath)
  const fileSelect = creatorPage.getByTestId('delivery-file-select')
  await fileSelect.waitFor({ state: 'visible' })
  await fileSelect.check()
  await creatorPage.setViewportSize({ width: 390, height: 844 })
  const editorOverflows = await creatorPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  assert.equal(editorOverflows, false, 'The editor fits a mobile viewport without horizontal scrolling')
  await creatorPage.setViewportSize({ width: 1440, height: 900 })

  await creatorPage.getByTestId('delivery-title').fill('Moonlit studio delivery')
  await creatorPage.getByTestId('delivery-note').fill('A finished illustration prepared for personal use.')
  await creatorPage.getByTestId('delivery-file-title').fill('Moonlit studio window')
  await creatorPage.getByTestId('delivery-file-note').fill('Personal use only. Please keep the artwork credit attached.')
  await creatorPage.getByTestId('delivery-preview').click()
  const preview = creatorPage.getByTestId('delivery-gallery')
  await preview.waitFor({ state: 'visible' })
  assert.match(await preview.innerText(), /Moonlit studio window/)
  assert.match(await preview.innerText(), /Personal use only/)

  await creatorPage.goto(`${baseUrl}#/delivery-editor/${briefId}`)
  await creatorPage.getByTestId('delivery-file-final').check()
  await creatorPage.getByTestId('delivery-publish').click()
  const shareLink = creatorPage.getByTestId('delivery-share-link')
  await shareLink.waitFor({ state: 'visible' })
  const shareUrl = await shareLink.inputValue()
  assert.match(shareUrl, /#\/delivery\/[^?]+\?token=[a-f0-9]{64}/, 'Publishing creates a tokenized client gallery link')
  assert.equal(shareUrl.includes('editorKey'), false, 'The creator key is never placed in the share URL')

  const editorToken = new URLSearchParams(shareUrl.split('?')[1] || '').get('token')
  assert.ok(editorToken, 'The URL includes a public share token')
  const editorKeyState = await creatorPage.evaluate(() => {
    const raw = localStorage.getItem('momo-deliveries-v1') || '{}'
    const records = JSON.parse(raw)
    return records['commission-delivery-smoke']?.editorKey || ''
  })
  assert.match(editorKeyState, /^[a-f0-9]{64}$/, 'The creator keeps a separate key for gallery updates')

  await creatorPage.getByTestId('delivery-title').fill('Moonlit studio final delivery')
  await creatorPage.getByTestId('delivery-publish').click()
  await creatorPage.getByRole('status').filter({ hasText: /published|已发布/ }).waitFor({ state: 'visible' })

  const clientPage = await clientContext.newPage()
  await clientPage.goto(shareUrl)
  await clientPage.getByLabel(/语言|Language|言語/).selectOption('en-US')

  const gallery = clientPage.getByTestId('delivery-gallery')
  await gallery.waitFor({ state: 'visible' })
  assert.match(await gallery.innerText(), /Moonlit studio final delivery/)
  assert.match(await gallery.innerText(), /Moonlit studio window/)
  assert.match(await gallery.innerText(), /artwork-delivery-example\.svg/)
  assert.match(await gallery.innerText(), /Personal use only/)
  assert.match(await gallery.innerText(), /\d+(?:\.\d+)?\s?(?:B|KB|MB)/)
  assert.ok(await gallery.locator('img').count(), 'The client view includes an image preview')

  const unauthorizedUpdate = await clientPage.evaluate(async ({ apiBase, token }) => {
    const response = await fetch(`${apiBase}/api/deliveries/${token}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: 'commission-delivery-smoke',
        title: 'Unauthorized client update',
        note: '',
        deliverables: [],
      }),
    })
    return response.status
  }, { apiBase: apiBaseUrl, token: editorToken })
  assert.equal(unauthorizedUpdate, 403, 'A client browser with only the share token cannot update the gallery')
  const unchanged = await fetch(`${apiBaseUrl}/api/deliveries/${editorToken}`).then((response) => response.json())
  assert.equal(unchanged.delivery.gallery.title, 'Moonlit studio final delivery', 'Rejected client update leaves the published gallery unchanged')

  const feedbackNote = clientPage.getByTestId('delivery-feedback-note')
  await feedbackNote.fill(changeNote)
  await clientPage.getByTestId('delivery-feedback-changes').click()
  await expectFeedbackSubmission(clientPage, 0, 'Changes requested', changeNote)

  await creatorPage.goto(`${baseUrl}#/commission-inbox`)
  await creatorPage.getByLabel(/语言|Language|言語/).selectOption('en-US')
  await creatorPage.getByTestId('inbox-filter-accepted').click()
  const creatorFeedback = creatorPage.getByTestId(`delivery-feedback-summary-${briefId}`)
  await creatorFeedback.waitFor({ state: 'visible' })
  await expectCreatorFeedback(creatorFeedback, 'Changes requested', changeNote)

  await clientPage.goto(shareUrl)
  await clientPage.getByTestId('delivery-gallery').waitFor({ state: 'visible' })
  await clientPage.getByTestId('delivery-feedback-note').fill(approvalNote)
  await clientPage.getByTestId('delivery-feedback-approve').click()
  await expectFeedbackSubmission(clientPage, 1, 'Approved', approvalNote)

  await creatorPage.goto(`${baseUrl}#/commission-inbox`)
  await creatorPage.getByLabel(/语言|Language|言語/).selectOption('en-US')
  await creatorPage.getByTestId('inbox-filter-accepted').click()
  const acceptedFeedback = creatorPage.getByTestId(`delivery-feedback-summary-${briefId}`)
  await acceptedFeedback.waitFor({ state: 'visible' })
  await expectCreatorFeedback(acceptedFeedback, 'Delivery approved', approvalNote)
  await expectCreatorFeedbackHistory(creatorPage, [
    { status: 'Changes requested', content: changeNote },
    { status: 'Delivery approved', content: approvalNote },
  ])

  await clientPage.goto(shareUrl)
  await clientPage.getByTestId('delivery-gallery').waitFor({ state: 'visible' })
  const individualDownload = clientPage.getByTestId('delivery-item-download').first()
  const [originalDownload] = await Promise.all([
    clientPage.waitForEvent('download'),
    individualDownload.click(),
  ])
  assert.equal(originalDownload.suggestedFilename(), 'artwork-delivery-example.svg')
  const downloadedOriginal = await readFile(await originalDownload.path())
  assert.deepEqual(downloadedOriginal, exampleBytes, 'Individual downloads preserve the uploaded original bytes')

  await clientPage.setViewportSize({ width: 390, height: 844 })
  const pageOverflows = await clientPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  assert.equal(pageOverflows, false, 'The client gallery fits a mobile viewport without horizontal scrolling')

  const zipDownloadEvent = clientPage.waitForEvent('download')
  await clientPage.getByTestId('delivery-download-all').click()
  const zipDownload = await zipDownloadEvent
  const entries = readZipEntries(await readFile(await zipDownload.path()))
  assert.equal(entries.length, 1, 'Download All contains each selected deliverable')
  assert.deepEqual(entries[0].contents, exampleBytes, 'The ZIP contains the unchanged uploaded original')
  assert.match(entries[0].name, /artwork-delivery-example\.svg$/)

  await creatorContext.close()
  await clientContext.close()
  process.stdout.write('Delivery gallery smoke passed: separate creator/client browsers published and updated a shared gallery, blocked a client update, recorded two feedback submissions, and showed them in the creator inbox.\n')
} finally {
  await browser?.close()
  for (const child of [appProcess, apiProcess]) {
    if (child?.exitCode === null) {
      child.kill('SIGTERM')
      await Promise.race([new Promise((resolve) => child.once('exit', resolve)), delay(5_000)])
      if (child.exitCode === null) child.kill('SIGKILL')
    }
  }
  await rm(runtimeDirectory, { recursive: true, force: true })
}

async function expectFeedbackSubmission(page, index, status, content) {
  const entry = page.getByTestId(`delivery-feedback-submission-${index}`)
  await entry.waitFor({ state: 'visible' })
  assert.match(await entry.getByTestId(`delivery-feedback-submission-status-${index}`).innerText(), new RegExp(status))
  assert.equal((await entry.getByTestId(`delivery-feedback-submission-content-${index}`).innerText()).trim(), content)
}

async function expectCreatorFeedback(summary, status, content) {
  const statusLabel = summary.getByTestId(`delivery-feedback-status-${briefId}`)
  await statusLabel.getByText(status, { exact: false }).waitFor({ state: 'visible', timeout: 10_000 })
  assert.match(await statusLabel.innerText(), new RegExp(status))
  assert.equal((await summary.getByTestId(`delivery-feedback-content-${briefId}`).innerText()).trim(), content)
  assert.ok(await summary.getByTestId(`delivery-feedback-submitted-at-${briefId}`).getAttribute('datetime'))
}

async function expectCreatorFeedbackHistory(page, entries) {
  await page.getByTestId(`delivery-feedback-summary-${briefId}`).locator('details summary').click()
  const history = page.getByTestId(`delivery-feedback-history-${briefId}`)
  await history.waitFor({ state: 'visible' })
  assert.equal(await history.getByTestId(new RegExp(`^delivery-feedback-history-entry-${briefId}-\\d+$`)).count(), entries.length)
  for (const [index, entry] of entries.entries()) {
    assert.match(await history.getByTestId(`delivery-feedback-history-status-${briefId}-${index}`).innerText(), new RegExp(entry.status))
    assert.equal((await history.getByTestId(`delivery-feedback-history-content-${briefId}-${index}`).innerText()).trim(), entry.content)
  }
}
