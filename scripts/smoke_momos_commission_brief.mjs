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
  process.env.COMMISSION_BRIEF_COPY_EVIDENCE_DIR || path.join(root, 'docs/verification/commission-brief-copy'),
)
const initialScreenshotPath = path.join(evidenceDirectory, 'commission-brief-preview-initial.png')
const copiedScreenshotPath = path.join(evidenceDirectory, 'commission-brief-copy-success.png')
const refreshedScreenshotPath = path.join(evidenceDirectory, 'commission-brief-preview-refreshed.png')
const restoredScreenshotPath = path.join(evidenceDirectory, 'commission-brief-preview-restored.png')
const canceledScreenshotPath = path.join(evidenceDirectory, 'commission-brief-preview-canceled.png')
const clipboardResultPath = path.join(evidenceDirectory, 'clipboard-result.txt')
const initialClipboardResultPath = path.join(evidenceDirectory, 'clipboard-initial-result.txt')
const initialEntry = {
  artworkType: 'scene',
  size: 'small',
  usage: 'personal',
  deadline: 'standard',
  idea: 'SMOKE-初稿：星光下的森林旅人。\n补充要求：保留旧书封面的星形纹样。',
  referenceText: '',
}
const editedEntry = {
  artworkType: 'scene',
  size: 'large',
  usage: 'commercial',
  deadline: 'rush',
  idea: 'SMOKE-更新稿：一位旅人在星光花园里阅读旧书。\n具体要求：保留中文题字，并让书页边缘带有暖金色微光。',
  referenceText: 'https://example.invalid/commission-brief-copy-updated',
}
const contactDetails = {
  clientName: 'SMOKE-不应复制的姓名',
  email: 'commission-brief-copy@example.invalid',
}

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke_momos_commission_brief.mjs\n使用已安装的 Chromium 启动应用，验证委托需求单预览、复制、草稿恢复和取消预览。可通过 COMMISSION_BRIEF_COPY_EVIDENCE_DIR 指定证据目录。')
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

async function fillEntry(page, fields) {
  await page.locator(`input[name="artworkType"][value="${fields.artworkType}"]`).check()
  await page.getByTestId('commission-size').selectOption(fields.size)
  await page.getByTestId('commission-usage').selectOption(fields.usage)
  await page.getByTestId('commission-deadline').selectOption(fields.deadline)
  await page.getByTestId('commission-idea').fill(fields.idea)
  await page.getByTestId('commission-references').fill(fields.referenceText)
}

async function expectEntry(page, fields) {
  await expect(page.locator(`input[name="artworkType"][value="${fields.artworkType}"]`)).toBeChecked()
  await expect(page.getByTestId('commission-size')).toHaveValue(fields.size)
  await expect(page.getByTestId('commission-usage')).toHaveValue(fields.usage)
  await expect(page.getByTestId('commission-deadline')).toHaveValue(fields.deadline)
  await expect(page.getByTestId('commission-idea')).toHaveValue(fields.idea)
  await expect(page.getByTestId('commission-references')).toHaveValue(fields.referenceText)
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

let browser
let serverProcess
const browserErrors = []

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
  let serverOutput = ''
  serverProcess.stdout.setEncoding('utf8').on('data', chunk => { serverOutput += chunk })
  serverProcess.stderr.setEncoding('utf8').on('data', chunk => { serverOutput += chunk })
  await waitForApp(appUrl, serverProcess, () => serverOutput)

  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  })
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(appUrl).origin })
  const page = await context.newPage()
  page.on('console', message => {
    if (message.type() === 'error') browserErrors.push(`console.error: ${message.text()}`)
  })
  page.on('pageerror', error => browserErrors.push(`pageerror: ${error.message}`))
  page.on('response', response => {
    if (response.status() >= 500) browserErrors.push(`HTTP ${response.status()}: ${response.url()}`)
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await page.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 200, body: '' }))
  await page.goto(`${appUrl}#/commission`, { waitUntil: 'domcontentloaded' })

  await fillEntry(page, initialEntry)
  await page.getByTestId('commission-name').fill(contactDetails.clientName)
  await page.getByTestId('commission-email').fill(contactDetails.email)
  const previewButton = page.getByTestId('preview-commission-brief')
  await previewButton.click()
  const preview = page.getByTestId('commission-brief-preview')
  await expect(preview).toBeVisible()
  const initialPreview = await preview.inputValue()
  assert.ok(initialPreview.includes(initialEntry.idea), 'The initial preview includes the entered idea')
  assert.match(initialPreview, /画作类型：完整场景\n画布尺寸：小尺寸\n使用方式：个人用途\n期望交付时间：时间灵活/, 'The initial preview uses clear Simplified Chinese option labels')
  assert.ok(!initialPreview.includes('参考链接'), 'The initial preview omits the blank optional reference field')
  assert.ok(!initialPreview.includes('暂无') && !initialPreview.includes('未填写'), 'The initial preview does not invent answers for blank fields')
  assert.ok(!initialPreview.includes(contactDetails.clientName), 'The initial preview excludes the client name')
  assert.ok(!initialPreview.includes(contactDetails.email), 'The initial preview excludes the email address')
  assert.ok(!initialPreview.includes('预算'), 'The initial preview does not invent a budget field')
  const fieldsBeforeInitialCopy = await formSnapshot(page)
  const storageBeforeInitialCopy = await localStorageSnapshot(page)
  await page.screenshot({ path: initialScreenshotPath, fullPage: true })

  await page.getByTestId('copy-brief-preview').click()
  const copyStatus = page.getByTestId('commission-copy-status')
  await expect(copyStatus).toHaveText('需求单已复制。')
  const initialClipboardText = await page.evaluate(() => navigator.clipboard.readText())
  assert.equal(initialClipboardText, initialPreview, 'The first clipboard copy exactly matches the first preview')
  assert.deepEqual(await formSnapshot(page), fieldsBeforeInitialCopy, 'Copying the first preview does not change the form')
  assert.deepEqual(await localStorageSnapshot(page), storageBeforeInitialCopy, 'Copying the first preview does not change browser storage')
  await writeFile(initialClipboardResultPath, initialClipboardText, 'utf8')
  await page.screenshot({ path: copiedScreenshotPath, fullPage: true })

  await fillEntry(page, editedEntry)
  await expect(preview).toBeVisible()
  const refreshedPreview = await preview.inputValue()
  assert.ok(refreshedPreview.includes(editedEntry.idea), 'The refreshed preview includes the edited idea')
  assert.ok(refreshedPreview.includes(editedEntry.referenceText), 'The refreshed preview includes the edited reference')
  assert.match(refreshedPreview, /创意说明：\nSMOKE-更新稿：[\s\S]*\n具体要求：保留中文题字，并让书页边缘带有暖金色微光。/, 'The refreshed preview preserves the idea line break and Chinese requirements')
  assert.ok(!refreshedPreview.includes(initialEntry.idea), 'The refreshed preview excludes the earlier idea')
  if (initialEntry.referenceText) {
    assert.ok(!refreshedPreview.includes(initialEntry.referenceText), 'The refreshed preview excludes the earlier reference')
  }
  assert.ok(!refreshedPreview.includes(contactDetails.clientName), 'The refreshed preview excludes the client name')
  assert.ok(!refreshedPreview.includes(contactDetails.email), 'The refreshed preview excludes the email address')
  assert.ok(!refreshedPreview.includes('预算'), 'The refreshed preview does not invent a budget field')
  await expect(copyStatus).toHaveCount(0)
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), initialClipboardText, 'Editing the open preview does not replace the clipboard before another copy')
  const fieldsBeforeRefreshedCopy = await formSnapshot(page)
  const storageBeforeRefreshedCopy = await localStorageSnapshot(page)
  await page.screenshot({ path: refreshedScreenshotPath, fullPage: true })

  await page.getByTestId('copy-brief-preview').click()
  await expect(copyStatus).toHaveText('需求单已复制。')
  const clipboardText = await page.evaluate(() => navigator.clipboard.readText())
  assert.equal(clipboardText, refreshedPreview, 'The second clipboard copy exactly matches the refreshed preview')
  assert.notEqual(clipboardText, initialClipboardText, 'The second clipboard copy replaces the first text')
  assert.deepEqual(await formSnapshot(page), fieldsBeforeRefreshedCopy, 'Copying the refreshed preview does not change the form')
  assert.deepEqual(await localStorageSnapshot(page), storageBeforeRefreshedCopy, 'Copying the refreshed preview does not change browser storage')
  assert.equal(await page.getByTestId('commission-submit-status').count(), 0, 'Copying does not submit the commission')
  await writeFile(clipboardResultPath, clipboardText, 'utf8')
  await page.screenshot({ path: copiedScreenshotPath, fullPage: true })

  await context.clearPermissions()
  await context.grantPermissions(['clipboard-read'], { origin: new URL(appUrl).origin })
  const clipboardWritePermission = await page.evaluate(async () => (await navigator.permissions.query({ name: 'clipboard-write' })).state)
  assert.equal(clipboardWritePermission, 'denied', 'The browser denies clipboard writes for the manual-copy fallback check')
  await page.getByTestId('copy-brief-preview').click()
  const copyFallbackMessage = page.getByTestId('commission-copy-status')
  await expect(copyFallbackMessage).toContainText('无法自动复制')
  assert.deepEqual(await preview.evaluate(textarea => ({
    start: textarea.selectionStart,
    end: textarea.selectionEnd,
    length: textarea.value.length,
  })), { start: 0, end: refreshedPreview.length, length: refreshedPreview.length }, 'The blocked clipboard fallback selects the full visible plain text')
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(appUrl).origin })

  const saveDraftButton = page.getByTestId('commission-save-draft')
  await saveDraftButton.click()
  await expect(page.getByTestId('commission-draft-status')).toBeVisible()
  const savedDraftText = await page.evaluate(key => localStorage.getItem(key), draftStorageKey)
  assert.ok(savedDraftText, 'Saving the form creates a local commission draft')
  assert.deepEqual(JSON.parse(savedDraftText), {
    version: 1,
    artworkType: editedEntry.artworkType,
    size: editedEntry.size,
    usage: editedEntry.usage,
    deadline: editedEntry.deadline,
    idea: editedEntry.idea,
    referenceText: editedEntry.referenceText,
  }, 'The draft contains the current commission fields without contact details')

  await page.reload({ waitUntil: 'domcontentloaded' })
  const resumeButton = page.getByTestId('commission-resume-draft')
  await expect(resumeButton).toBeVisible()
  await resumeButton.click()
  await expectEntry(page, editedEntry)
  await expect(page.getByTestId('commission-name')).toHaveValue('')
  await expect(page.getByTestId('commission-email')).toHaveValue('')
  await previewButton.click()
  await expect(preview).toBeVisible()
  const restoredPreview = await preview.inputValue()
  assert.ok(restoredPreview.includes(editedEntry.idea), 'The preview after restore includes the saved idea')
  assert.ok(restoredPreview.includes(editedEntry.referenceText), 'The preview after restore includes the saved reference')
  assert.equal(restoredPreview, refreshedPreview, 'The preview after restoring a draft matches its previously saved fields')
  assert.ok(!restoredPreview.includes(contactDetails.clientName), 'The restored preview excludes the client name')
  assert.ok(!restoredPreview.includes(contactDetails.email), 'The restored preview excludes the email address')
  await page.screenshot({ path: restoredScreenshotPath, fullPage: true })

  await page.getByTestId('commission-name').fill(contactDetails.clientName)
  await page.getByTestId('commission-email').fill(contactDetails.email)
  const fieldsBeforeCancel = await formSnapshot(page)
  const storageBeforeCancel = await localStorageSnapshot(page)
  await page.getByTestId('cancel-commission-preview').click()
  await expect(preview).toHaveCount(0)
  await expect(previewButton).toHaveAttribute('aria-expanded', 'false')
  assert.deepEqual(await formSnapshot(page), fieldsBeforeCancel, 'Canceling preview does not change any form field')
  assert.deepEqual(await localStorageSnapshot(page), storageBeforeCancel, 'Canceling preview does not change saved browser data')
  assert.equal(await page.evaluate(key => localStorage.getItem(key), draftStorageKey), savedDraftText, 'Canceling preview leaves the saved commission draft unchanged')
  await page.screenshot({ path: canceledScreenshotPath, fullPage: true })

  assert.deepEqual(browserErrors, [], `The browser has no console errors, uncaught page errors, or HTTP 5xx responses: ${browserErrors.join('; ')}`)
  await context.close()
  console.log(`委托需求单真实浏览器检查通过：初稿与修改稿均已复制并核对实际剪贴板；修改时预览即时更新且旧成功提示消失；复制未修改表单或本地存储、未提交；草稿已重新打开恢复，取消预览未更改数据。`)
} finally {
  await browser?.close()
  await stopServer(serverProcess)
}
