import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const appPath = '/momos-atelier/#/commission'
const evidenceDirectory = path.resolve(
  process.env.COMMISSION_DRAFT_RESUME_EVIDENCE_DIR || path.join(root, 'docs/verification/commission-draft-resume'),
)
const screenshotPath = path.join(evidenceDirectory, 'commission-draft-restored-after-reopen.png')
const clipboardPath = path.join(evidenceDirectory, 'commission-brief-after-reopen.txt')
const resultPath = path.join(evidenceDirectory, 'resume-after-browser-reopen.json')
const storageKey = 'momo-commission-brief-draft-v1'
const defaultFields = {
  artworkType: 'portrait',
  size: 'small',
  usage: 'personal',
  deadline: 'standard',
  idea: '',
  referenceText: '',
}
const savedFields = {
  artworkType: 'scene',
  size: 'large',
  usage: 'commercial',
  deadline: 'rush',
  idea: 'SMOKE-旅人在星光花园中阅读旧书。',
  referenceText: 'https://example.invalid/commission-draft-reference',
}
const updatedFields = {
  ...savedFields,
  size: 'medium',
  idea: 'SMOKE-重新打开后修改：旅人在星光花园中阅读旧书。',
  referenceText: 'https://example.invalid/commission-draft-reference-updated',
}

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke_momos_draft_resume_recovery.mjs\n启动真实应用与 Chromium 持久化上下文，验证保存、刷新、关闭浏览器、重新打开、手动恢复、修改、再次保存和真实需求单复制。')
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
      throw new Error(`Vite 启动前退出。\n${getOutput()}`)
    }
    try {
      if ((await fetch(url)).ok) return
    } catch {}
    await delay(200)
  }
  throw new Error(`Vite 未能在 ${url} 启动。\n${getOutput()}`)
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

function monitorPage(page, browserErrors) {
  page.on('console', message => {
    if (message.type() === 'error') browserErrors.push(`console.error: ${message.text()}`)
  })
  page.on('pageerror', error => browserErrors.push(`pageerror: ${error.message}`))
  page.on('response', response => {
    if (response.status() >= 500) browserErrors.push(`HTTP ${response.status()}: ${response.url()}`)
  })
}

async function openCommissionPage(context, url, browserErrors) {
  const page = context.pages()[0] || await context.newPage()
  monitorPage(page, browserErrors)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await page.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 200, body: '' }))
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId('submit-commission')).toBeVisible()
  return page
}

async function startPersistentContext(userDataDirectory) {
  return chromium.launchPersistentContext(userDataDirectory, {
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
    viewport: { width: 1440, height: 1100 },
  })
}

async function fillFields(page, fields) {
  await page.locator(`input[name="artworkType"][value="${fields.artworkType}"]`).check()
  await page.getByTestId('commission-size').selectOption(fields.size)
  await page.getByTestId('commission-usage').selectOption(fields.usage)
  await page.getByTestId('commission-deadline').selectOption(fields.deadline)
  await page.getByTestId('commission-idea').fill(fields.idea)
  await page.getByTestId('commission-references').fill(fields.referenceText)
}

async function expectFields(page, fields) {
  await expect(page.locator(`input[name="artworkType"][value="${fields.artworkType}"]`)).toBeChecked()
  await expect(page.getByTestId('commission-size')).toHaveValue(fields.size)
  await expect(page.getByTestId('commission-usage')).toHaveValue(fields.usage)
  await expect(page.getByTestId('commission-deadline')).toHaveValue(fields.deadline)
  await expect(page.getByTestId('commission-idea')).toHaveValue(fields.idea)
  await expect(page.getByTestId('commission-references')).toHaveValue(fields.referenceText)
}

async function readSavedDraft(page) {
  return page.evaluate(key => {
    const value = localStorage.getItem(key)
    return value ? JSON.parse(value) : null
  }, storageKey)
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

async function localStorageSnapshot(page) {
  return page.evaluate(() => Object.fromEntries(
    Array.from({ length: localStorage.length }, (_, index) => {
      const key = localStorage.key(index)
      return [key, localStorage.getItem(key)]
    }),
  ))
}

let serverProcess
let context
let temporaryDirectory
const browserErrors = []

try {
  await mkdir(evidenceDirectory, { recursive: true })
  temporaryDirectory = await mkdtemp(path.join(process.env.TMPDIR || os.tmpdir(), 'momos-draft-resume-'))
  const profileDirectory = path.join(temporaryDirectory, 'chromium-profile')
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
  await waitForApp(`http://127.0.0.1:${port}${appPath}`, serverProcess, () => serverOutput)

  context = await startPersistentContext(profileDirectory)
  let page = await openCommissionPage(context, appUrl, browserErrors)
  await expectFields(page, defaultFields)
  await fillFields(page, savedFields)
  await expect(page.getByTestId('commission-save-draft')).toBeEnabled()
  await page.getByTestId('commission-save-draft').click()
  assert.deepEqual(await readSavedDraft(page), { version: 1, ...savedFields }, '真实 localStorage 保存全部可编辑草稿字段')

  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId('commission-resume-draft')).toBeVisible()
  await expectFields(page, defaultFields)
  await page.getByTestId('commission-resume-draft').click()
  await expectFields(page, savedFields)

  await context.close()
  context = await startPersistentContext(profileDirectory)
  page = await openCommissionPage(context, appUrl, browserErrors)
  await expect(page.getByTestId('commission-resume-draft')).toBeVisible()
  await expectFields(page, defaultFields)
  await page.getByTestId('commission-resume-draft').click()
  await expectFields(page, savedFields)

  await fillFields(page, updatedFields)
  await page.getByTestId('commission-save-draft').click()
  assert.deepEqual(await readSavedDraft(page), { version: 1, ...updatedFields }, '重新打开后修改并再次保存的内容写入真实 localStorage')
  await context.close()
  context = await startPersistentContext(profileDirectory)
  page = await openCommissionPage(context, appUrl, browserErrors)
  await expect(page.getByTestId('commission-resume-draft')).toBeVisible()
  await expectFields(page, defaultFields)
  await page.getByTestId('commission-resume-draft').click()
  await expectFields(page, updatedFields)
  await page.screenshot({ path: screenshotPath, fullPage: true })

  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(appUrl).origin })
  await page.getByTestId('preview-commission-brief').click()
  const preview = page.getByTestId('commission-brief-preview')
  await expect(preview).toBeVisible()
  const restoredPreview = await preview.inputValue()
  assert.ok(restoredPreview.includes(updatedFields.idea), '浏览器重新打开后的需求单包含修改后的创意说明')
  assert.ok(restoredPreview.includes(updatedFields.referenceText), '浏览器重新打开后的需求单包含修改后的参考链接')
  const fieldsBeforeCopy = await formSnapshot(page)
  const storageBeforeCopy = await localStorageSnapshot(page)
  await page.getByTestId('copy-brief-preview').click()
  await expect(page.getByTestId('commission-copy-status')).toHaveText('需求单已复制。')
  const clipboardText = await page.evaluate(() => navigator.clipboard.readText())
  assert.equal(clipboardText, restoredPreview, '浏览器重新打开后实际剪贴板与恢复后的需求单预览逐字一致')
  assert.deepEqual(await formSnapshot(page), fieldsBeforeCopy, '复制恢复后的需求单不修改任何表单字段')
  assert.deepEqual(await localStorageSnapshot(page), storageBeforeCopy, '复制恢复后的需求单不修改浏览器存储')
  assert.equal(await page.getByTestId('commission-submit-status').count(), 0, '复制恢复后的需求单不会提交委托')
  await writeFile(clipboardPath, clipboardText, 'utf8')

  assert.deepEqual(browserErrors, [], `浏览器无 console.error、未捕获页面异常或 HTTP 5xx：${browserErrors.join('; ')}`)
  const result = {
    result: '通过',
    checks: [
      '真实应用中多字段草稿保存到 localStorage',
      '刷新和重新打开后保留默认表单，手动点击后才恢复草稿',
      '刷新后手动恢复全部草稿字段',
      '关闭 Chromium 持久化上下文并重新启动后手动恢复字段',
      '重新打开后修改并再次保存，再重启浏览器核对修改内容',
      '浏览器重启恢复后真实复制需求单，剪贴板与预览逐字一致且不修改表单、存储或提交委托',
      '无 console.error、未捕获页面异常或 HTTP 5xx',
    ],
    screenshot: path.basename(screenshotPath),
    clipboard: path.basename(clipboardPath),
  }
  await writeFile(resultPath, `${JSON.stringify(result, null, 2)}\n`)
  console.log(`委托草稿续填恢复烟测通过：${result.checks.join('；')}。截图：${screenshotPath}`)
} finally {
  await context?.close()
  await stopServer(serverProcess)
  if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true })
}
