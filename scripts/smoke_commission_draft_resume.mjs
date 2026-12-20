import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const appPath = '/momos-atelier/'
const evidenceDirectory = path.resolve(
  process.env.COMMISSION_DRAFT_RESUME_EVIDENCE_DIR || path.join(root, 'docs/verification/commission-draft-resume'),
)
const screenshotPath = path.join(evidenceDirectory, 'commission-draft-restored.png')
const commissionStorageKey = 'momo-commission-briefs-v1'
const entry = {
  artworkType: 'scene',
  size: 'large',
  usage: 'commercial',
  deadline: 'rush',
  idea: 'SMOKE-画面中的旅人正在星光花园里读一本旧书。',
  referenceText: 'https://example.invalid/commission-draft-reference',
  clientName: 'SMOKE-勿存联系人',
  email: 'commission-draft-smoke@example.invalid',
  attachmentName: 'SMOKE-勿存附件.png',
}

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('Usage: node scripts/smoke_commission_draft_resume.mjs\nLaunches the app in installed Chromium and exercises commission draft save, restore, submit, and clear behavior.')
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

async function actionButton(page, testIds, namePattern, description) {
  for (const testId of testIds) {
    const button = page.getByTestId(testId)
    if (await button.count()) return button
  }
  const button = page.getByRole('button', { name: namePattern })
  if (await button.count()) return button
  throw new Error(`Could not find the ${description} button by its test id or visible label.`)
}

async function localStorageSnapshot(page) {
  return page.evaluate(() => Object.fromEntries(
    Array.from({ length: localStorage.length }, (_, index) => {
      const key = localStorage.key(index)
      return [key, localStorage.getItem(key)]
    }),
  ))
}

function findMatchingObject(value, expected) {
  if (!value || typeof value !== 'object') return null
  if (Object.entries(expected).every(([key, expectedValue]) => value[key] === expectedValue)) return value
  const children = Array.isArray(value) ? value : Object.values(value)
  for (const child of children) {
    const match = findMatchingObject(child, expected)
    if (match) return match
  }
  return null
}

function parseStorageSnapshot(snapshot) {
  return Object.entries(snapshot).flatMap(([key, raw]) => {
    try {
      return [{ key, value: JSON.parse(raw) }]
    } catch {
      return []
    }
  })
}

function findStoredDraft(snapshot, fields = entry) {
  const expected = {
    artworkType: fields.artworkType,
    size: fields.size,
    usage: fields.usage,
    deadline: fields.deadline,
    idea: fields.idea,
    referenceText: fields.referenceText,
  }
  for (const stored of parseStorageSnapshot(snapshot)) {
    if (stored.key === commissionStorageKey) continue
    const match = findMatchingObject(stored.value, expected)
    if (match) return { ...stored, draft: match }
  }
  return null
}

function findCommissionRecords(snapshot) {
  try {
    const records = JSON.parse(snapshot[commissionStorageKey] || '[]')
    return Array.isArray(records) ? records : []
  } catch {
    return []
  }
}

async function fillDraft(page, fields = entry, includeSensitive = true) {
  await page.locator(`input[name="artworkType"][value="${fields.artworkType}"]`).check()
  await page.getByTestId('commission-size').selectOption(fields.size)
  await page.getByTestId('commission-usage').selectOption(fields.usage)
  await page.getByTestId('commission-deadline').selectOption(fields.deadline)
  await page.getByTestId('commission-idea').fill(fields.idea)
  await page.getByTestId('commission-references').fill(fields.referenceText)
  if (includeSensitive) {
    await page.getByTestId('commission-name').fill(fields.clientName)
    await page.getByTestId('commission-email').fill(fields.email)
  }
  const fileInputs = page.locator('input[type="file"]')
  if (await fileInputs.count()) {
    await fileInputs.first().setInputFiles({
      name: fields.attachmentName,
      mimeType: 'image/png',
      buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    })
  }
}

async function expectFormValues(page, fields = entry) {
  await expect(page.locator(`input[name="artworkType"][value="${fields.artworkType}"]`)).toBeChecked()
  await expect(page.getByTestId('commission-size')).toHaveValue(fields.size)
  await expect(page.getByTestId('commission-usage')).toHaveValue(fields.usage)
  await expect(page.getByTestId('commission-deadline')).toHaveValue(fields.deadline)
  await expect(page.getByTestId('commission-idea')).toHaveValue(fields.idea)
  await expect(page.getByTestId('commission-references')).toHaveValue(fields.referenceText)
}

async function expectNoSensitiveDraftData(snapshot) {
  const candidate = findStoredDraft(snapshot)
  assert.ok(candidate, 'The saved commission draft exists in browser localStorage')
  const serialized = JSON.stringify(candidate.draft)
  assert.ok(!serialized.includes(entry.clientName), 'The draft does not persist the client name')
  assert.ok(!serialized.includes(entry.email), 'The draft does not persist the email address')
  assert.ok(!serialized.includes(entry.attachmentName), 'The draft does not persist attachment metadata')
  assert.doesNotMatch(serialized, /"(?:attachment|attachments|file|files|upload|uploads)"\s*:/i, 'The draft does not persist attachment fields')
  return candidate
}

let browser
let serverProcess
const browserErrors = []

function monitorPage(page) {
  page.on('console', message => {
    if (message.type() === 'error') browserErrors.push(`console.error: ${message.text()}`)
  })
  page.on('pageerror', error => browserErrors.push(`pageerror: ${error.message}`))
  page.on('response', response => {
    if (response.status() >= 500) browserErrors.push(`HTTP ${response.status()}: ${response.url()}`)
  })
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
  let page = await context.newPage()
  monitorPage(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await page.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 200, body: '' }))
  await page.goto(`${appUrl}#/commission`, { waitUntil: 'domcontentloaded' })

  let submitButton = page.getByTestId('submit-commission')
  await expect(submitButton).toBeVisible()

  await fillDraft(page)
  assert.equal(findStoredDraft(await localStorageSnapshot(page)), null, 'Typing without saving does not persist a draft')
  assert.equal(findCommissionRecords(await localStorageSnapshot(page)).length, 0, 'Typing does not create a commission record')
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId('commission-idea')).toHaveValue('')
  await expect(page.getByTestId('commission-size')).toHaveValue('small')
  await expect(page.getByTestId('commission-usage')).toHaveValue('personal')
  await expect(page.getByTestId('commission-deadline')).toHaveValue('standard')
  assert.equal(findStoredDraft(await localStorageSnapshot(page)), null, 'Reloading unsaved form data does not restore it')
  assert.equal(findCommissionRecords(await localStorageSnapshot(page)).length, 0, 'Reloading unsaved form data does not submit it')

  await page.evaluate(() => {
    window.__smokeCommissionSubmitEvents = 0
    document.querySelector('form.commission-layout')?.addEventListener('submit', () => {
      window.__smokeCommissionSubmitEvents += 1
    }, true)
  })
  await fillDraft(page)
  const saveButton = await actionButton(
    page,
    ['commission-draft-save', 'save-commission-draft', 'commission-save-draft'],
    /save.*draft|draft.*save|保存.*草稿/i,
    'save draft',
  )
  await saveButton.focus()
  await expect(saveButton).toBeFocused()
  await page.keyboard.press('Enter')
  await expect.poll(async () => Boolean(findStoredDraft(await localStorageSnapshot(page)))).toBe(true)
  assert.equal(findCommissionRecords(await localStorageSnapshot(page)).length, 0, 'Saving a draft does not create a commission record')
  assert.equal(await page.evaluate(() => window.__smokeCommissionSubmitEvents), 0, 'Saving a draft does not submit the commission form')
  await expectNoSensitiveDraftData(await localStorageSnapshot(page))

  await page.close()
  page = await context.newPage()
  monitorPage(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await page.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 200, body: '' }))
  await page.goto(`${appUrl}#/commission`, { waitUntil: 'domcontentloaded' })
  submitButton = page.getByTestId('submit-commission')
  await page.evaluate(() => {
    window.__smokeCommissionSubmitEvents = 0
    document.querySelector('form.commission-layout')?.addEventListener('submit', () => {
      window.__smokeCommissionSubmitEvents += 1
    }, true)
  })
  await expect(page.getByTestId('commission-resume-draft')).toBeVisible()
  const restoreButton = await actionButton(
    page,
    ['commission-draft-restore', 'restore-commission-draft', 'restore-commission', 'commission-resume-draft'],
    /restore.*draft|draft.*restore|resume.*draft|draft.*resume|continue.*draft|恢复.*草稿|继续.*草稿/i,
    'restore draft',
  )
  await expect(restoreButton).toBeVisible()
  await restoreButton.focus()
  await expect(restoreButton).toBeFocused()
  await page.keyboard.press('Enter')
  await expectFormValues(page)
  assert.equal(await page.evaluate(() => window.__smokeCommissionSubmitEvents), 0, 'Restoring a draft does not submit the commission form')
  assert.equal(findCommissionRecords(await localStorageSnapshot(page)).length, 0, 'Restoring a draft does not create a commission record')
  await expect(page.getByTestId('commission-name')).toHaveValue('')
  await expect(page.getByTestId('commission-email')).toHaveValue('')
  const fileInputs = page.locator('input[type="file"]')
  if (await fileInputs.count()) {
    assert.equal(await fileInputs.first().evaluate(input => input.files.length), 0, 'The attachment is not restored from a draft')
  }
  await expectNoSensitiveDraftData(await localStorageSnapshot(page))
  await page.screenshot({ path: screenshotPath, fullPage: true })

  await page.getByTestId('commission-name').fill(entry.clientName)
  await page.getByTestId('commission-email').fill(entry.email)
  await page.evaluate(() => {
    const original = Storage.prototype.setItem
    window.__smokeOriginalStorageSetItem = original
    window.__smokeFailCommissionWrite = true
    Storage.prototype.setItem = function (key, value) {
      if (key === 'momo-commission-briefs-v1' && window.__smokeFailCommissionWrite) {
        window.__smokeFailCommissionWrite = false
        throw new DOMException('Smoke-injected commission storage failure', 'QuotaExceededError')
      }
      return original.call(this, key, value)
    }
  })
  await submitButton.click()
  await expect.poll(() => page.evaluate(() => window.__smokeFailCommissionWrite)).toBe(false)
  await expectFormValues(page)
  await expect(page.getByTestId('commission-name')).toHaveValue(entry.clientName)
  await expect(page.getByTestId('commission-email')).toHaveValue(entry.email)
  await expect(submitButton).toBeEnabled()
  await expectNoSensitiveDraftData(await localStorageSnapshot(page))
  assert.equal(findCommissionRecords(await localStorageSnapshot(page)).length, 0, 'A failed submit does not create a commission record')

  await page.evaluate(() => {
    if (window.__smokeOriginalStorageSetItem) Storage.prototype.setItem = window.__smokeOriginalStorageSetItem
  })
  await submitButton.click()
  await expect(submitButton).toBeDisabled()
  await expect(page.getByRole('status').filter({ hasText: /已保存到画室收件箱|saved to the studio inbox/i })).toBeVisible()
  const submittedSnapshot = await localStorageSnapshot(page)
  const records = findCommissionRecords(submittedSnapshot)
  assert.equal(records.length, 1, 'A successful submit creates exactly one commission record')
  assert.equal(records[0].artworkType, entry.artworkType)
  assert.equal(records[0].size, entry.size)
  assert.equal(records[0].usage, entry.usage)
  assert.equal(records[0].deadline, entry.deadline)
  assert.equal(records[0].idea, entry.idea)
  assert.deepEqual(records[0].references, [entry.referenceText])
  assert.equal(records[0].clientName, entry.clientName)
  assert.equal(records[0].email, entry.email)
  assert.equal(findStoredDraft(submittedSnapshot), null, 'Successful submit clears the saved draft')

  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId('commission-idea')).toHaveValue('')
  assert.equal(findStoredDraft(await localStorageSnapshot(page)), null, 'Successful submission does not prompt to restore the cleared draft')

  const clearedFields = {
    ...entry,
    artworkType: 'portrait',
    size: 'small',
    usage: 'personal',
    deadline: 'standard',
    idea: 'SMOKE-手动清除后的暂存内容。',
    referenceText: 'https://example.invalid/commission-draft-clear-reference',
    clientName: 'SMOKE-清除联系人',
    email: 'commission-draft-clear@example.invalid',
    attachmentName: 'SMOKE-清除附件.png',
  }
  await fillDraft(page, clearedFields)
  const saveAgainButton = await actionButton(
    page,
    ['commission-draft-save', 'save-commission-draft', 'commission-save-draft'],
    /save.*draft|draft.*save|保存.*草稿/i,
    'save draft for manual clear',
  )
  await saveAgainButton.click()
  await expect.poll(async () => Boolean(findStoredDraft(await localStorageSnapshot(page), clearedFields))).toBe(true)
  const clearButton = await actionButton(
    page,
    ['commission-draft-clear', 'clear-commission-draft', 'discard-commission-draft', 'commission-clear-draft'],
    /clear.*draft|discard.*draft|delete.*draft|放弃.*草稿|清除.*草稿|删除.*草稿/i,
    'clear draft',
  )
  await clearButton.click()
  assert.equal(findStoredDraft(await localStorageSnapshot(page), clearedFields), null, 'Manual clear removes the saved draft')
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId('commission-idea')).toHaveValue('')
  const restoreActions = page.getByTestId('commission-resume-draft').or(page.getByRole('button', { name: /restore.*draft|draft.*restore|resume.*draft|draft.*resume|continue.*draft|恢复.*草稿|继续.*草稿/i }))
  await expect(restoreActions).toHaveCount(0)
  assert.equal(findCommissionRecords(await localStorageSnapshot(page)).length, 1, 'Draft save and clear do not duplicate the one submitted commission record')
  assert.deepEqual(browserErrors, [], `The browser has no console errors, uncaught page errors, or HTTP 5xx responses: ${browserErrors.join('; ')}`)

  await context.close()
  console.log(`Commission draft resume smoke passed: unsaved edits stay transient; keyboard save and close/reopen/restore preserves options and text without contacts or attachments; failed submit retains the form; successful submit creates one record and clears the draft; manual clear prevents restore; no console errors, page errors, or HTTP 5xx. Screenshot: ${screenshotPath}`)
} finally {
  await browser?.close()
  await stopServer(serverProcess)
}
