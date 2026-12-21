import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const appPath = '/momos-atelier/'
const draftStorageKey = 'momo-commission-brief-draft-v1'
const evidenceDirectory = path.resolve(
  process.env.COMMISSION_DRAFT_TRANSFER_EVIDENCE_DIR || path.join(root, 'docs/verification/commission-draft-transfer'),
)
const exportedDraftPath = path.join(evidenceDirectory, 'commission-brief-draft.json')
const clipboardPath = path.join(evidenceDirectory, 'clipboard.txt')
const viteLogPath = path.join(evidenceDirectory, 'vite.log')
const browserErrorsPath = path.join(evidenceDirectory, 'browser-errors.json')
const resultPath = path.join(evidenceDirectory, 'result.json')
const screenshots = {
  source: path.join(evidenceDirectory, 'source-filled.png'),
  invalid: path.join(evidenceDirectory, 'invalid-file-unchanged.png'),
  canceled: path.join(evidenceDirectory, 'import-canceled-unchanged.png'),
  importPreview: path.join(evidenceDirectory, 'import-preview.png'),
  refreshed: path.join(evidenceDirectory, 'imported-edited-refreshed.png'),
  copied: path.join(evidenceDirectory, 'copied-summary.png'),
}

const sourceEntry = {
  artworkType: 'scene',
  size: 'large',
  usage: 'commercial',
  deadline: 'rush',
  idea: 'SMOKE-旧浏览器初稿：星光花园里的旅人正在读一本旧书。\n第二行要求：保留书页边缘的暖金色微光。',
  referenceText: 'https://example.invalid/smoke-reference-one\nhttps://example.invalid/smoke-reference-two',
  clientName: 'SMOKE-旧浏览器联系人',
  email: 'old-browser@example.invalid',
}
const destinationEntry = {
  artworkType: 'portrait',
  size: 'small',
  usage: 'personal',
  deadline: 'standard',
  idea: 'SMOKE-目标浏览器原稿：这段内容在取消导入或读取无效文件后必须保持不变。',
  referenceText: 'https://example.invalid/destination-original',
  clientName: 'SMOKE-目标浏览器联系人',
  email: 'destination@example.invalid',
}
const editedEntry = {
  artworkType: 'scene',
  size: 'medium',
  usage: 'personal',
  deadline: 'standard',
  idea: 'SMOKE-迁移后修改稿：旅人把旧书合上，抬头看见星光花园。\n第三行要求：画面保留安静的蓝绿色夜色和一盏暖灯。',
  referenceText: 'https://example.invalid/smoke-reference-edited\nhttps://example.invalid/smoke-reference-edited-two',
}

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke_momos_draft_transfer.mjs\n使用 Chromium 验证委托草稿 JSON 下载、隔离浏览器上下文导入、取消/无效文件保护、编辑刷新与预览复制。可通过 COMMISSION_DRAFT_TRANSFER_EVIDENCE_DIR 指定脱敏证据目录。')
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
      if ((await fetch(url)).ok) return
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

async function localStorageSnapshot(page) {
  return page.evaluate(() => Object.fromEntries(
    Array.from({ length: localStorage.length }, (_, index) => {
      const key = localStorage.key(index)
      return [key, localStorage.getItem(key)]
    }),
  ))
}

async function formSnapshot(page) {
  return page.evaluate(() => ({
    artworkType: document.querySelector('input[name="artworkType"]:checked')?.value ?? '',
    size: document.querySelector('[data-testid="commission-size"]')?.value ?? '',
    usage: document.querySelector('[data-testid="commission-usage"]')?.value ?? '',
    deadline: document.querySelector('[data-testid="commission-deadline"]')?.value ?? '',
    idea: document.querySelector('[data-testid="commission-idea"]')?.value ?? '',
    referenceText: document.querySelector('[data-testid="commission-references"]')?.value ?? '',
    clientName: document.querySelector('[data-testid="commission-name"]')?.value ?? '',
    email: document.querySelector('[data-testid="commission-email"]')?.value ?? '',
  }))
}

async function fillEntry(page, fields, includeContact = true) {
  await page.locator(`input[name="artworkType"][value="${fields.artworkType}"]`).check()
  await page.getByTestId('commission-size').selectOption(fields.size)
  await page.getByTestId('commission-usage').selectOption(fields.usage)
  await page.getByTestId('commission-deadline').selectOption(fields.deadline)
  await page.getByTestId('commission-idea').fill(fields.idea)
  await page.getByTestId('commission-references').fill(fields.referenceText)
  if (includeContact) {
    await page.getByTestId('commission-name').fill(fields.clientName)
    await page.getByTestId('commission-email').fill(fields.email)
  }
}

async function expectEntry(page, fields, includeContact = false) {
  await expect(page.locator(`input[name="artworkType"][value="${fields.artworkType}"]`)).toBeChecked()
  await expect(page.getByTestId('commission-size')).toHaveValue(fields.size)
  await expect(page.getByTestId('commission-usage')).toHaveValue(fields.usage)
  await expect(page.getByTestId('commission-deadline')).toHaveValue(fields.deadline)
  await expect(page.getByTestId('commission-idea')).toHaveValue(fields.idea)
  await expect(page.getByTestId('commission-references')).toHaveValue(fields.referenceText)
  if (includeContact) {
    await expect(page.getByTestId('commission-name')).toHaveValue(fields.clientName)
    await expect(page.getByTestId('commission-email')).toHaveValue(fields.email)
  }
}

async function chooseFile(page, content, name) {
  const buffer = Buffer.from(typeof content === 'string' ? content : JSON.stringify(content, null, 2))
  await page.getByTestId('commission-draft-file-input').setInputFiles({
    name,
    mimeType: 'application/json',
    buffer,
  })
}

async function waitForImportStatus(page) {
  const status = page.getByTestId('commission-draft-import-status')
  await expect(status).toBeVisible()
  return status
}

function monitorPage(page, browserErrors, label) {
  page.on('console', message => {
    if (message.type() === 'error') browserErrors.push(`[${label}] console.error: ${message.text()}`)
  })
  page.on('pageerror', error => browserErrors.push(`[${label}] pageerror: ${error.message}`))
  page.on('response', response => {
    if (response.status() >= 500) browserErrors.push(`[${label}] HTTP ${response.status()}: ${response.url()}`)
  })
}

async function configurePage(page, appUrl, browserErrors, label) {
  monitorPage(page, browserErrors, label)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await page.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 200, body: '' }))
  await page.goto(`${appUrl}#/commission`, { waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId('commission-idea')).toBeVisible()
}

let browser
let serverProcess
let serverOutput = ''
const browserErrors = []
const result = {
  status: 'failed',
  evidenceDirectory,
  steps: [],
}

try {
  await mkdir(evidenceDirectory, { recursive: true })
  const port = await unusedPort()
  const appUrl = `http://127.0.0.1:${port}${appPath}`
  serverProcess = spawn(process.execPath, [
    'node_modules/vite/bin/vite.js',
    '--host', '127.0.0.1',
    '--port', String(port),
    '--strictPort',
    '--bypass-lock',
  ], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  serverProcess.stdout.setEncoding('utf8').on('data', chunk => { serverOutput += chunk })
  serverProcess.stderr.setEncoding('utf8').on('data', chunk => { serverOutput += chunk })
  await waitForApp(appUrl, serverProcess, () => serverOutput)
  result.steps.push('vite-ready')

  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  })
  const origin = new URL(appUrl).origin
  const sourceContext = await browser.newContext({ viewport: { width: 1440, height: 1100 } })
  await sourceContext.grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
  const sourcePage = await sourceContext.newPage()
  await configurePage(sourcePage, appUrl, browserErrors, 'source')
  await fillEntry(sourcePage, sourceEntry)
  await sourcePage.getByTestId('commission-save-draft').click()
  await expect(sourcePage.getByTestId('commission-draft-status')).toContainText('草稿已保存在此设备')
  const sourceStored = await sourcePage.evaluate(key => localStorage.getItem(key), draftStorageKey)
  assert.ok(sourceStored, '旧浏览器已保存本地草稿')
  assert.doesNotMatch(sourceStored, /SMOKE-旧浏览器联系人|old-browser@example\.invalid/i, '本地草稿不保存联系人')
  await sourcePage.screenshot({ path: screenshots.source, fullPage: true })

  const downloadPromise = sourcePage.waitForEvent('download')
  await sourcePage.getByTestId('commission-export-draft').click()
  const download = await downloadPromise
  await download.saveAs(exportedDraftPath)
  const exportedText = await (await import('node:fs/promises')).readFile(exportedDraftPath, 'utf8')
  const exportedEnvelope = JSON.parse(exportedText)
  assert.deepEqual(Object.keys(exportedEnvelope).sort(), ['draft', 'format', 'version'], '导出文件只包含公开信封字段')
  assert.equal(exportedEnvelope.format, 'momo-commission-brief-draft')
  assert.equal(exportedEnvelope.version, 1)
  assert.deepEqual(Object.keys(exportedEnvelope.draft).sort(), ['artworkType', 'deadline', 'idea', 'referenceText', 'size', 'usage'], '导出只包含当前草稿字段')
  assert.deepEqual(exportedEnvelope.draft, {
    artworkType: sourceEntry.artworkType,
    size: sourceEntry.size,
    usage: sourceEntry.usage,
    deadline: sourceEntry.deadline,
    idea: sourceEntry.idea,
    referenceText: sourceEntry.referenceText,
  }, '导出内容来自当前表单而不是旧快照')
  assert.doesNotMatch(exportedText, /clientName|email|attachment|附件|old-browser@example\.invalid/i, '导出文件不包含联系人或附件字段')
  result.steps.push('exported-and-whitelisted')

  const destinationContext = await browser.newContext({ viewport: { width: 1440, height: 1100 } })
  await destinationContext.grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
  const destinationPage = await destinationContext.newPage()
  await configurePage(destinationPage, appUrl, browserErrors, 'destination')
  await fillEntry(destinationPage, destinationEntry)
  await destinationPage.getByTestId('commission-save-draft').click()
  await expect(destinationPage.getByTestId('commission-draft-status')).toContainText('草稿已保存在此设备')
  const originalForm = await formSnapshot(destinationPage)
  const originalStorage = await localStorageSnapshot(destinationPage)

  await chooseFile(destinationPage, '{not-json', 'invalid.json')
  const invalidStatus = await waitForImportStatus(destinationPage)
  await expect(invalidStatus).toHaveAttribute('role', 'alert')
  await expect(destinationPage.getByTestId('commission-import-preview')).toHaveCount(0)
  assert.deepEqual(await formSnapshot(destinationPage), originalForm, '无效文件不改变目标表单')
  assert.deepEqual(await localStorageSnapshot(destinationPage), originalStorage, '无效文件不改变目标浏览器存储')
  await destinationPage.screenshot({ path: screenshots.invalid, fullPage: true })
  result.steps.push('invalid-file-preserved')

  await chooseFile(destinationPage, exportedEnvelope, 'commission-brief-draft.json')
  await expect(destinationPage.getByTestId('commission-import-preview')).toBeVisible()
  const previewText = await destinationPage.getByTestId('commission-import-preview').innerText()
  assert.match(previewText, /文本|需求内容/, '导入预览说明可恢复文本内容')
  assert.match(previewText, /附件.*重新选择/, '导入预览明确说明本地附件需重新选择')
  await destinationPage.screenshot({ path: screenshots.importPreview, fullPage: true })
  await destinationPage.getByTestId('commission-cancel-import').click()
  await expect(destinationPage.getByTestId('commission-import-preview')).toHaveCount(0)
  await expect(destinationPage.getByTestId('commission-draft-import-status')).toContainText('已取消导入')
  assert.deepEqual(await formSnapshot(destinationPage), originalForm, '取消导入不改变目标表单')
  assert.deepEqual(await localStorageSnapshot(destinationPage), originalStorage, '取消导入不改变目标浏览器存储')
  await destinationPage.screenshot({ path: screenshots.canceled, fullPage: true })
  result.steps.push('cancel-import-preserved')

  await chooseFile(destinationPage, exportedEnvelope, 'commission-brief-draft.json')
  await expect(destinationPage.getByTestId('commission-import-preview')).toBeVisible()
  await destinationPage.getByTestId('commission-confirm-import').click()
  await expect(destinationPage.getByTestId('commission-draft-import-status')).toContainText('草稿已导入并保存')
  await expectEntry(destinationPage, sourceEntry)
  assert.equal(await destinationPage.getByTestId('commission-name').inputValue(), destinationEntry.clientName, '导入不覆盖目标浏览器的称呼')
  assert.equal(await destinationPage.getByTestId('commission-email').inputValue(), destinationEntry.email, '导入不覆盖目标浏览器的邮箱')
  const importedStored = await destinationPage.evaluate(key => localStorage.getItem(key), draftStorageKey)
  assert.deepEqual(JSON.parse(importedStored), { version: 1, ...exportedEnvelope.draft }, '确认导入后只持久化草稿白名单')
  result.steps.push('isolated-context-imported')

  await fillEntry(destinationPage, { ...editedEntry, clientName: destinationEntry.clientName, email: destinationEntry.email })
  await destinationPage.getByTestId('commission-save-draft').click()
  await expect(destinationPage.getByTestId('commission-draft-status')).toContainText('草稿已保存在此设备')
  await destinationPage.reload({ waitUntil: 'domcontentloaded' })
  await expect(destinationPage.getByTestId('commission-resume-draft')).toBeVisible()
  await destinationPage.getByTestId('commission-resume-draft').click()
  await expectEntry(destinationPage, editedEntry)
  await expect(destinationPage.getByTestId('commission-name')).toHaveValue('')
  await expect(destinationPage.getByTestId('commission-email')).toHaveValue('')
  result.steps.push('edited-and-refreshed')

  await destinationPage.getByTestId('preview-commission-brief').click()
  const briefPreview = destinationPage.getByTestId('commission-brief-preview')
  await expect(briefPreview).toBeVisible()
  const summary = await briefPreview.inputValue()
  assert.ok(summary.includes(editedEntry.idea), '复制入口预览包含修改后的多行创意')
  assert.ok(summary.includes(editedEntry.referenceText), '复制入口预览包含修改后的参考链接')
  assert.doesNotMatch(summary, /SMOKE-目标浏览器联系人|destination@example\.invalid/i, '复制摘要不包含联系人')
  await destinationPage.getByTestId('copy-brief-preview').click()
  await expect(destinationPage.getByTestId('commission-copy-status')).toHaveText('需求单已复制。')
  const clipboardText = await destinationPage.evaluate(() => navigator.clipboard.readText())
  assert.equal(clipboardText, summary, '实际剪贴板文本与预览完全一致')
  assert.ok(clipboardText.includes('创意说明：\nSMOKE-迁移后修改稿：'), '剪贴板保留中文多行内容')
  await writeFile(clipboardPath, clipboardText, 'utf8')
  await destinationPage.screenshot({ path: screenshots.refreshed, fullPage: true })
  await destinationPage.screenshot({ path: screenshots.copied, fullPage: true })
  result.steps.push('summary-copied')

  await sourceContext.close()
  await destinationContext.close()
  assert.deepEqual(browserErrors, [], `浏览器无 console.error、页面异常或 HTTP 5xx：${browserErrors.join('; ')}`)
  result.status = 'passed'
  result.message = '委托草稿文件迁移真实浏览器检查通过。'
  console.log('委托草稿文件迁移检查通过：已下载并校验脱敏 JSON，在隔离浏览器上下文中验证无效/取消保护、导入、编辑刷新和实际剪贴板复制。')
} catch (error) {
  result.error = error instanceof Error ? error.stack || error.message : String(error)
  throw error
} finally {
  await browser?.close()
  await stopServer(serverProcess)
  await mkdir(evidenceDirectory, { recursive: true })
  await writeFile(viteLogPath, serverOutput, 'utf8')
  await writeFile(browserErrorsPath, `${JSON.stringify(browserErrors, null, 2)}\n`, 'utf8')
  await writeFile(resultPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8')
}
