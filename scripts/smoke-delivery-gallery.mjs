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
const excludedPath = fileURLToPath(new URL('../public/artwork-review-example.svg', import.meta.url))
const exampleBytes = await readFile(examplePath)
let briefId
const clientName = '月光画室客户'
const deliveryDate = '2026-12-11'
const quoteInfo = '已确认报价：人民币 1,280 元，尾款已结清。'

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
let clientBrowser

try {
  const browserOptions = {
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  }
  ;[browser, clientBrowser] = await Promise.all([chromium.launch(browserOptions), chromium.launch(browserOptions)])
  await waitFor(`${apiBaseUrl}/health`, { API: apiProcess }, 'API')
  await waitFor(baseUrl, { Vite: appProcess }, 'Vite')

  const creatorContext = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } })
  const clientContext = await clientBrowser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } })

  const creatorPage = await creatorContext.newPage()
  await creatorPage.goto(`${baseUrl}#/commission`)
  await creatorPage.getByLabel(/语言|Language|言語/).selectOption('en-US')
  await creatorPage.getByTestId('commission-name').fill('交付画廊冒烟客户')
  await creatorPage.getByTestId('commission-email').fill('delivery@example.test')
  await creatorPage.getByTestId('commission-idea').fill('请绘制一幅月光下的画室窗景插画，交付个人收藏使用的最终原图。')
  await creatorPage.getByTestId('submit-commission').click()
  await creatorPage.getByRole('status').filter({ hasText: /Saved to the studio inbox/ }).waitFor({ state: 'visible' })
  await creatorPage.goto(`${baseUrl}#/commission-inbox`)
  const brief = creatorPage.getByTestId('commission-inbox-item').filter({ hasText: '交付画廊冒烟客户' })
  const editorLink = brief.locator('[data-testid^="delivery-editor-"]')
  await editorLink.waitFor({ state: 'visible' })
  briefId = (await editorLink.getAttribute('href')).split('/').at(-1)
  await brief.getByTestId(`inbox-status-${briefId}`).selectOption('accepted')
  await creatorPage.getByTestId('inbox-filter-in-progress').click()
  await creatorPage.getByTestId(`delivery-editor-${briefId}`).click()
  await creatorPage.getByTestId('delivery-editor').waitFor({ state: 'visible' })
  assert.match(await creatorPage.locator('.selected-deliverables').innerText(), /Select files from the project library/)
  assert.equal(await creatorPage.getByTestId('delivery-preview').isDisabled(), true, 'An empty collection explains how to choose files and cannot be previewed')
  assert.equal(await creatorPage.getByTestId('delivery-publish').isDisabled(), true, 'An empty collection cannot be published')

  await creatorPage.getByTestId('delivery-upload-input').setInputFiles([examplePath, excludedPath])
  const fileSelect = creatorPage.locator('.available-file').filter({ hasText: 'artwork-delivery-example.svg' }).getByTestId('delivery-file-select')
  await fileSelect.waitFor({ state: 'visible' })
  await fileSelect.check()
  const fileCards = creatorPage.locator('.deliverable-edit-card')
  await fileCards.filter({ hasText: 'artwork-review-example.svg' }).getByRole('button', { name: 'Move up', exact: true }).click()
  assert.match(await fileCards.first().innerText(), /artwork-review-example\.svg/, 'The creator can reorder selected artwork')
  await fileCards.filter({ hasText: 'artwork-delivery-example.svg' }).getByRole('button', { name: 'Move up', exact: true }).click()
  assert.match(await fileCards.first().innerText(), /artwork-delivery-example\.svg/, 'The selected order can be adjusted again')
  await creatorPage.locator('.available-file').filter({ hasText: 'artwork-review-example.svg' }).getByTestId('delivery-file-select').uncheck()
  await creatorPage.setViewportSize({ width: 390, height: 844 })
  const editorOverflows = await creatorPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  assert.equal(editorOverflows, false, 'The editor fits a mobile viewport without horizontal scrolling')
  await creatorPage.setViewportSize({ width: 1440, height: 900 })

  await creatorPage.getByTestId('delivery-title').fill('Moonlit studio delivery')
  await creatorPage.getByTestId('delivery-client-name').fill(clientName)
  await creatorPage.getByTestId('delivery-date').fill(deliveryDate)
  await creatorPage.getByTestId('delivery-quote-info').fill(quoteInfo)
  await creatorPage.getByTestId('delivery-note').fill('A finished illustration prepared for personal use.')
  await creatorPage.getByTestId('delivery-file-title').fill('Moonlit studio window')
  await creatorPage.getByTestId('delivery-file-note').fill('Personal use only. Please keep the artwork credit attached.')
  await creatorPage.getByTestId('delivery-preview').click()
  const preview = creatorPage.getByTestId('delivery-gallery')
  await preview.waitFor({ state: 'visible' })
  assert.match(await preview.innerText(), /Moonlit studio window/)
  assert.match(await preview.innerText(), /Personal use only/)
  assert.equal(await preview.getByTestId('delivery-item-filename').count(), 1, 'The preview includes only the selected artwork')
  assert.equal((await preview.innerText()).includes('artwork-review-example.svg'), false, 'An unselected file is absent from the preview')

  await creatorPage.goto(`${baseUrl}#/delivery-editor/${briefId}`)
  await creatorPage.getByTestId('delivery-file-final').check()
  await creatorPage.getByTestId('delivery-publish').click()
  const shareLink = creatorPage.getByTestId('delivery-share-link')
  await shareLink.waitFor({ state: 'visible' })
  const shareUrl = await shareLink.inputValue()
  assert.match(shareUrl, /#\/delivery\/[^?]+\?token=[a-f0-9]{64}/, 'Publishing creates a tokenized client gallery link')
  assert.equal(shareUrl.includes('editorKey'), false, 'The creator key is never placed in the share URL')
  await creatorContext.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(baseUrl).origin })
  await creatorPage.getByRole('button', { name: 'Copy link', exact: true }).click()
  await creatorPage.getByRole('status').filter({ hasText: 'Gallery link copied.' }).waitFor({ state: 'visible' })
  assert.equal(await creatorPage.evaluate(() => navigator.clipboard.readText()), shareUrl, 'Copy link places the generated client URL on the clipboard')

  const editorToken = new URLSearchParams(shareUrl.split('?')[1] || '').get('token')
  assert.ok(editorToken, 'The URL includes a public share token')
  const editorKeyState = await creatorPage.evaluate((id) => {
    const raw = localStorage.getItem('momo-deliveries-v1') || '{}'
    const records = JSON.parse(raw)
    return records[id]?.editorKey || ''
  }, briefId)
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
  assert.match(await gallery.innerText(), new RegExp(clientName))
  assert.match(await gallery.innerText(), new RegExp(quoteInfo))
  assert.equal(await gallery.locator(`time[datetime="${deliveryDate}"]`).count(), 1, 'The delivery date reaches the independent client browser')
  assert.match(await gallery.innerText(), /\d+(?:\.\d+)?\s?(?:B|KB|MB)/)
  assert.equal(await gallery.getByTestId('delivery-item-filename').count(), 1, 'The client sees only the selected artwork')
  assert.equal((await gallery.innerText()).includes('artwork-review-example.svg'), false, 'An unselected file is absent from the client gallery')
  await gallery.locator('img').first().waitFor({ state: 'visible' })
  assert.ok(await gallery.locator('img').first().evaluate((image) => image.complete && image.naturalWidth > 0), 'The client preview loads the uploaded image')
  await clientPage.getByTestId('delivery-image-preview').first().click()
  const imageDialog = clientPage.getByTestId('delivery-image-dialog')
  await imageDialog.waitFor({ state: 'visible' })
  assert.ok(await imageDialog.locator('img').evaluate((image) => image.complete && image.naturalWidth > 0), 'The large image preview loads the artwork')
  await clientPage.getByTestId('delivery-image-close').click()
  await imageDialog.waitFor({ state: 'hidden' })
  assert.equal(await clientPage.getByTestId('delivery-feedback').count(), 0, 'Read-only delivery hides client feedback controls')
  assert.equal(await clientPage.getByTestId('client-shortlist').count(), 0, 'Read-only delivery hides shortlist controls')
  assert.equal(await clientPage.getByTestId('client-revision-review').count(), 0, 'Read-only delivery hides revision entry points')
  await clientPage.reload({ waitUntil: 'domcontentloaded' })
  await gallery.waitFor({ state: 'visible' })
  assert.match(await gallery.innerText(), /Moonlit studio final delivery/)
  assert.match(await gallery.innerText(), /Personal use only/)
  assert.match(await gallery.innerText(), new RegExp(clientName))
  assert.match(await gallery.innerText(), new RegExp(quoteInfo))
  assert.equal(await gallery.locator(`time[datetime="${deliveryDate}"]`).count(), 1, 'The delivery date survives refresh')
  assert.equal(await gallery.getByTestId('delivery-item-filename').count(), 1, 'The published selection survives a fresh client page load')
  assert.equal((await gallery.innerText()).includes('artwork-review-example.svg'), false, 'Reloading never exposes the unselected file')

  const unauthorizedUpdate = await clientPage.evaluate(async ({ apiBase, token, projectId }) => {
    const response = await fetch(`${apiBase}/api/deliveries/${token}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId,
        title: 'Unauthorized client update',
        note: '',
        deliverables: [],
      }),
    })
    return response.status
  }, { apiBase: apiBaseUrl, token: editorToken, projectId: briefId })
  assert.equal(unauthorizedUpdate, 403, 'A client browser with only the share token cannot update the gallery')
  const unchanged = await fetch(`${apiBaseUrl}/api/deliveries/${editorToken}`).then((response) => response.json())
  assert.equal(unchanged.delivery.gallery.title, 'Moonlit studio final delivery', 'Rejected client update leaves the published gallery unchanged')
  const unauthorizedFeedback = await clientPage.evaluate(async ({ apiBase, token }) => {
    const response = await fetch(`${apiBase}/api/deliveries/${token}/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'approved', feedback: '客户尝试修改只读交付状态' }),
    })
    return response.status
  }, { apiBase: apiBaseUrl, token: editorToken })
  assert.equal(unauthorizedFeedback, 403, 'A read-only gallery rejects client feedback writes at the API')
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
  process.stdout.write('交付画廊冒烟通过：真实提交委托和图片上传，选择排序、发布更新与复制链接，独立客户浏览器大图预览，刷新后保留称呼、日期、报价及说明，原文件和 ZIP 字节一致，未选文件不显示，移动端无溢出，只读写入返回 403。\n')
} finally {
  await browser?.close()
  await clientBrowser?.close()
  for (const child of [appProcess, apiProcess]) {
    if (child?.exitCode === null) {
      child.kill('SIGTERM')
      await Promise.race([new Promise((resolve) => child.once('exit', resolve)), delay(5_000)])
      if (child.exitCode === null) child.kill('SIGKILL')
    }
  }
  await rm(runtimeDirectory, { recursive: true, force: true })
}

