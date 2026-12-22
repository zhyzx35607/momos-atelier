import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { access, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect as playwrightExpect } from '@playwright/test'

const expect = playwrightExpect.configure({ timeout: 30_000 })
const root = fileURLToPath(new URL('../', import.meta.url))
const appPath = '/momos-atelier/'
const draftStorageKey = 'momo-commission-brief-draft-v1'
const initialWorkId = 'cloud-tea'
const replacementWorkId = 'sakura-dream'
const savedEntry = {
  artworkType: 'scene',
  size: 'large',
  usage: 'commercial',
  deadline: 'rush',
  idea: 'SMOKE-已保存需求：旅人在云端花园中读书。\n请保留书页上的中文题字和暖金色微光。',
  referenceText: 'https://example.invalid/work-to-commission/mood\nhttps://example.invalid/work-to-commission/palette',
}
const unsavedEntry = {
  ...savedEntry,
  artworkType: 'character',
  size: 'medium',
  usage: 'personal',
  deadline: 'standard',
  idea: 'SMOKE-未保存修改：旅人抱着旧书坐在星光长椅上。\n替换参考作品时请保留这段文字、换行和其他选项。',
  referenceText: `${savedEntry.referenceText}\nhttps://example.invalid/work-to-commission/live-edit`,
}
const contactDetails = {
  clientName: 'SMOKE-private-commission-client',
  email: 'smoke-private-commission@example.invalid',
}
const originalTmpdir = process.env.TMPDIR

let browserTemp

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke_work_to_commission.mjs\n启动真实 Vite 应用，使用已安装的 Chromium 验证作品参考带入、显式替换、保留表单和草稿、预览与实际剪贴板，以及移除参考和清除草稿。用 WORK_TO_COMMISSION_EVIDENCE_DIR 指定证据目录（默认 docs/verification/work-to-commission/）；会生成截图、clipboard-result.txt 和 result.json。可用 CHROMIUM_PATH 指定现有浏览器；不会安装浏览器或模拟应用接口。')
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

function startApp(port) {
  const server = spawn(process.execPath, [
    'node_modules/vite/bin/vite.js',
    '--host', '127.0.0.1',
    '--port', String(port),
    '--strictPort',
    '--bypass-lock',
  ], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  let startupError
  const captureOutput = chunk => { output = (output + chunk).slice(-32_000) }
  server.stdout.setEncoding('utf8').on('data', captureOutput)
  server.stderr.setEncoding('utf8').on('data', captureOutput)
  server.once('error', error => { startupError = error })
  return { server, getOutput: () => output, getStartupError: () => startupError }
}

async function waitForApp(url, app) {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (app.getStartupError()) throw app.getStartupError()
    if (app.server.exitCode !== null || app.server.signalCode !== null) {
      throw new Error(`Vite exited before starting.\n${app.getOutput()}`)
    }
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(2_000) })).ok) return
    } catch {}
    await delay(200)
  }
  throw new Error(`Vite did not become reachable at ${url}.\n${app.getOutput()}`)
}

async function stopServer(server) {
  if (!server || server.exitCode !== null || server.signalCode !== null || !server.pid) return
  const exited = new Promise(resolve => server.once('exit', resolve))
  server.kill('SIGTERM')
  const stopped = await Promise.race([exited.then(() => true), delay(2_000).then(() => false)])
  if (!stopped) {
    server.kill('SIGKILL')
    await exited
  }
}

async function launchBrowser(executablePath) {
  const originalWorkingDirectory = process.cwd()
  process.chdir(root)
  try {
    assert.equal(await realpath('/proc/self/cwd'), await realpath(root), 'Chromium temporary files stay in the workspace')
    browserTemp = await mkdtemp('/proc/self/cwd/.work-to-commission-chromium-')
    process.env.TMPDIR = browserTemp
    return await chromium.launch({ executablePath, args: ['--no-sandbox'] })
  } finally {
    process.chdir(originalWorkingDirectory)
  }
}

async function fillEntry(page, entry) {
  await page.locator(`input[name="artworkType"][value="${entry.artworkType}"]`).check()
  await page.getByTestId('commission-size').selectOption(entry.size)
  await page.getByTestId('commission-usage').selectOption(entry.usage)
  await page.getByTestId('commission-deadline').selectOption(entry.deadline)
  await page.getByTestId('commission-idea').fill(entry.idea)
  await page.getByTestId('commission-references').fill(entry.referenceText)
}

async function expectEntry(page, entry) {
  await expect(page.locator(`input[name="artworkType"][value="${entry.artworkType}"]`)).toBeChecked()
  await expect(page.getByTestId('commission-size')).toHaveValue(entry.size)
  await expect(page.getByTestId('commission-usage')).toHaveValue(entry.usage)
  await expect(page.getByTestId('commission-deadline')).toHaveValue(entry.deadline)
  await expect(page.getByTestId('commission-idea')).toHaveValue(entry.idea)
  await expect(page.getByTestId('commission-references')).toHaveValue(entry.referenceText)
}

async function storedDraft(page) {
  return page.evaluate(key => localStorage.getItem(key), draftStorageKey)
}

function hashQuery(url) {
  const hash = new URL(url).hash
  const queryStart = hash.indexOf('?')
  return new URLSearchParams(queryStart < 0 ? '' : hash.slice(queryStart + 1))
}

function expectDraftFields(rawDraft, entry) {
  assert.ok(rawDraft, 'Saving a draft creates a local commission draft')
  const draft = JSON.parse(rawDraft)
  for (const [field, value] of Object.entries(entry)) {
    assert.equal(draft[field], value, `The saved draft preserves ${field}`)
  }
  assert.equal(draft.version, 1, 'Work references retain the compatible version-1 draft format')
  assert.ok(!Object.hasOwn(draft, 'clientName'), 'The saved draft excludes the client name')
  assert.ok(!Object.hasOwn(draft, 'email'), 'The saved draft excludes the email address')
  return draft
}

function expectDraftReference(rawDraft, entry, work) {
  const draft = expectDraftFields(rawDraft, entry)
  if (work) {
    assert.equal(draft.workReferenceId, work.id, 'The saved draft records the selected artwork ID')
  } else {
    assert.ok(!draft.workReferenceId, 'The saved draft does not retain a removed artwork reference')
  }
}

async function navigate(page, label, routePattern) {
  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: label, exact: true }).click()
  await page.waitForURL(routePattern)
}

async function openArtwork(page, workId, { fromReferencePicker = false } = {}) {
  let returnToken = null
  if (fromReferencePicker) {
    await page.getByTestId('commission-change-work-reference').click()
    await page.waitForURL(url => url.hash.startsWith('#/works?'))
    returnToken = hashQuery(page.url()).get('commissionReturn')
    assert.ok(returnToken, 'The reference picker carries a one-time commission return token into the gallery')
  } else {
    await navigate(page, '作品集', /#\/works(?:\?|$)/)
  }
  await page.locator(`button[data-testid="work-card-${workId}"]`).click()
  const lightbox = page.getByTestId('work-lightbox')
  await expect(lightbox).toBeVisible()
  await page.waitForURL(url => {
    const query = hashQuery(url.href)
    return query.get('work') === workId && (!returnToken || query.get('commissionReturn') === returnToken)
  })
  return {
    id: workId,
    title: (await lightbox.locator('.lightbox-header h2').textContent()).trim(),
    url: `${new URL(appUrl).origin}${appPath}#/works?work=${encodeURIComponent(workId)}`,
  }
}

async function carryArtworkToCommission(page, work) {
  const returnToken = hashQuery(page.url()).get('commissionReturn')
  const action = page.getByTestId('work-lightbox').getByTestId('work-reference-commission')
  await expect(action).toBeVisible()
  await action.click()
  await page.waitForURL(url => {
    if (!url.hash.startsWith('#/commission?')) return false
    const query = hashQuery(url.href)
    return query.get('work') === work.id && (!returnToken || query.get('return') === returnToken)
  })
  await expect(page.getByTestId('commission-idea')).toBeVisible()
}

async function expectReference(page, work) {
  const reference = page.getByTestId('commission-work-reference')
  await expect(reference).toBeVisible()
  await expect(reference).toContainText(work.title)
  const link = reference.getByRole('link').filter({ hasText: work.title })
  await expect(link).toHaveCount(1)
  assert.equal(await link.evaluate(anchor => anchor.href), work.url, 'The named artwork reference links to its real detail URL')
  await expect(page.getByTestId('commission-remove-work-reference')).toBeVisible()
}

async function expectChoice(page, incomingWork) {
  const choice = page.getByTestId('commission-reference-choice')
  await expect(choice).toBeVisible()
  await expect(choice).toContainText(incomingWork.title)
  await expect(page.getByTestId('commission-confirm-work-reference')).toBeEnabled()
  await expect(page.getByTestId('commission-keep-work-reference')).toBeEnabled()
}

async function expectContactDetails(page, details = contactDetails) {
  await expect(page.getByTestId('commission-name')).toHaveValue(details.clientName)
  await expect(page.getByTestId('commission-email')).toHaveValue(details.email)
}

async function freshDocument(context, previousPage, appUrl, route = '') {
  await previousPage.close()
  const nextPage = await context.newPage()
  await nextPage.goto(`${appUrl}${route}`, { waitUntil: 'domcontentloaded' })
  await expect(nextPage.getByRole('navigation', { name: '主导航' })).toBeVisible()
  return nextPage
}

async function showPreview(page) {
  const preview = page.getByTestId('commission-brief-preview')
  if (!await preview.isVisible()) await page.getByTestId('preview-commission-brief').click()
  await expect(preview).toBeVisible()
  return preview
}

function expectBrief(text, entry, selectedWork, excludedWork) {
  assert.ok(text.startsWith('委托需求简报'), 'The existing commission brief preview is used')
  assert.ok(text.includes(entry.idea), 'The preview preserves the complete multiline commission idea')
  assert.ok(text.includes(entry.referenceText), 'The preview retains all free reference links')
  assert.ok(text.includes('参考估价（非正式报价）'), 'The preview retains its indicative-price wording')
  assert.ok(!text.includes(contactDetails.clientName), 'The shareable preview excludes the private client name')
  assert.ok(!text.includes(contactDetails.email), 'The shareable preview excludes the private email address')
  if (selectedWork) {
    assert.ok(text.includes(selectedWork.title), 'The preview includes the selected artwork title')
    assert.ok(text.includes(selectedWork.url), 'The preview includes the selected artwork detail URL')
  }
  if (excludedWork) {
    assert.ok(!text.includes(excludedWork.title), 'The preview excludes the earlier or removed artwork title')
    assert.ok(!text.includes(excludedWork.url), 'The preview excludes the earlier or removed artwork URL')
  }
}

const evidenceDirectory = resolve(root, process.env.WORK_TO_COMMISSION_EVIDENCE_DIR || 'docs/verification/work-to-commission')
const artifactPaths = {
  clipboardText: join(evidenceDirectory, 'clipboard-result.txt'),
  viteOutput: join(evidenceDirectory, 'vite-output.txt'),
  result: join(evidenceDirectory, 'result.json'),
}
await mkdir(evidenceDirectory, { recursive: true })
const startedAt = new Date().toISOString()
const consoleErrors = []
const pageErrors = []
const serverErrors = []
const cleanupErrors = []
const completedChecks = []
const screenshots = []
let app
let browser
let context
let page
let appUrl
let browserPath
let initialWork
let replacementWork
let clipboardLength = 0
let failure

async function screenshot(name) {
  const path = join(evidenceDirectory, name)
  await page.screenshot({
    path,
    fullPage: true,
    mask: [page.getByTestId('commission-name'), page.getByTestId('commission-email')],
    maskColor: '#222222',
  })
  screenshots.push(name)
}

try {
  console.log(`Work-to-commission evidence: ${evidenceDirectory}`)
  const port = await unusedPort()
  appUrl = `http://127.0.0.1:${port}${appPath}`
  app = startApp(port)
  await waitForApp(appUrl, app)
  browserPath = process.env.CHROMIUM_PATH || chromium.executablePath()
  await access(browserPath)
  browser = await launchBrowser(browserPath)
  context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, locale: 'zh-CN' })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(appUrl).origin })
  context.on('page', openedPage => {
    openedPage.on('console', message => {
      if (message.type() === 'error') consoleErrors.push({ text: message.text(), location: message.location() })
    })
    openedPage.on('pageerror', error => pageErrors.push(error.stack || error.message))
  })
  context.on('response', response => {
    if (response.status() >= 500) serverErrors.push({ status: response.status(), url: response.url() })
  })
  page = await context.newPage()
  await page.goto(appUrl, { waitUntil: 'domcontentloaded' })
  initialWork = await openArtwork(page, initialWorkId)
  await screenshot('01-work-detail.png')
  await carryArtworkToCommission(page, initialWork)
  await expectReference(page, initialWork)
  await expect(page.getByTestId('commission-reference-choice')).toHaveCount(0)
  await fillEntry(page, savedEntry)
  await page.getByTestId('commission-name').fill(contactDetails.clientName)
  await page.getByTestId('commission-email').fill(contactDetails.email)
  await page.getByTestId('commission-save-draft').click()
  await expect(page.getByTestId('commission-draft-status')).toContainText('草稿已保存')
  const initialDraft = await storedDraft(page)
  expectDraftReference(initialDraft, savedEntry, initialWork)
  await screenshot('02-reference-and-draft.png')
  completedChecks.push('Real home → artwork detail → existing commission form; named artwork link and version-1 local draft verified')

  await navigate(page, '委托', /#\/commission$/)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId('commission-resume-draft')).toBeEnabled()
  await page.getByTestId('commission-resume-draft').click()
  await expectEntry(page, savedEntry)
  await expectReference(page, initialWork)
  await expectContactDetails(page, { clientName: '', email: '' })
  await screenshot('03-draft-restored.png')
  completedChecks.push('Explicit draft restore recovers all saved fields and the artwork reference without saving contact details')

  page = await freshDocument(context, page, appUrl)
  replacementWork = await openArtwork(page, replacementWorkId)
  await carryArtworkToCommission(page, replacementWork)
  await expectChoice(page, replacementWork)
  assert.equal(await storedDraft(page), initialDraft, 'Entering with another artwork does not silently overwrite an existing local draft')
  await screenshot('04-saved-draft-replacement-choice.png')
  await page.getByTestId('commission-keep-work-reference').click()
  await expect(page.getByTestId('commission-reference-choice')).toHaveCount(0)
  await expectEntry(page, savedEntry)
  await expectReference(page, initialWork)
  assert.equal(await storedDraft(page), initialDraft, 'Keeping the saved reference leaves the local draft unchanged')
  await screenshot('05-saved-draft-kept.png')

  page = await freshDocument(context, page, appUrl)
  assert.deepEqual(await openArtwork(page, replacementWorkId), replacementWork, 'The replacement artwork remains the same real gallery entry')
  await carryArtworkToCommission(page, replacementWork)
  await expectChoice(page, replacementWork)
  assert.equal(await storedDraft(page), initialDraft, 'The saved-draft replacement remains pending until explicitly confirmed')
  await page.getByTestId('commission-confirm-work-reference').click()
  await expect(page.getByTestId('commission-reference-choice')).toHaveCount(0)
  await expectEntry(page, savedEntry)
  await expectReference(page, replacementWork)
  assert.equal(await storedDraft(page), initialDraft, 'Confirming an incoming artwork restores the other draft fields without silently saving over the draft')
  completedChecks.push('A saved-draft-only entry requires an explicit keep/replace choice; both choices preserve all other saved fields and free links')

  await fillEntry(page, unsavedEntry)
  await page.getByTestId('commission-name').fill(contactDetails.clientName)
  await page.getByTestId('commission-email').fill(contactDetails.email)
  assert.deepEqual(await openArtwork(page, initialWorkId, { fromReferencePicker: true }), initialWork, 'The form reference picker returns to the real artwork gallery')
  await carryArtworkToCommission(page, initialWork)
  await expectChoice(page, initialWork)
  await expectEntry(page, unsavedEntry)
  await expectContactDetails(page)
  await expectReference(page, replacementWork)
  await screenshot('06-live-form-replacement-choice.png')
  await page.getByTestId('commission-keep-work-reference').click()
  await expect(page.getByTestId('commission-reference-choice')).toHaveCount(0)
  await expectEntry(page, unsavedEntry)
  await expectContactDetails(page)
  await expectReference(page, replacementWork)
  assert.equal(await storedDraft(page), initialDraft, 'Canceling a live replacement preserves the independently saved draft')

  await openArtwork(page, initialWorkId, { fromReferencePicker: true })
  await carryArtworkToCommission(page, initialWork)
  await expectChoice(page, initialWork)
  await page.getByTestId('commission-confirm-work-reference').click()
  await expect(page.getByTestId('commission-reference-choice')).toHaveCount(0)
  await expectEntry(page, unsavedEntry)
  await expectContactDetails(page)
  await expectReference(page, initialWork)
  assert.equal(await storedDraft(page), initialDraft, 'Confirming a live replacement does not automatically overwrite the saved draft')
  completedChecks.push('Live unsaved options, multiline idea, free links, and contact fields survive gallery navigation, canceling, and confirmed reference replacement')

  const preview = await showPreview(page)
  const copiedPreview = await preview.inputValue()
  expectBrief(copiedPreview, unsavedEntry, initialWork, replacementWork)
  await page.getByTestId('copy-brief-preview').click()
  await expect(page.getByTestId('commission-copy-status')).toContainText('需求单已复制')
  const clipboardText = await page.evaluate(() => navigator.clipboard.readText())
  assert.equal(clipboardText, copiedPreview, 'The actual system clipboard matches the displayed brief exactly')
  clipboardLength = clipboardText.length
  await writeFile(artifactPaths.clipboardText, clipboardText, 'utf8')
  await screenshot('07-preview-and-actual-clipboard.png')
  await page.getByTestId('commission-save-draft').click()
  const replacementDraft = await storedDraft(page)
  expectDraftReference(replacementDraft, unsavedEntry, initialWork)
  completedChecks.push('Existing brief preview and actual Clipboard API output include the chosen artwork title/detail URL and preserve free links, while excluding contacts and the previous artwork')

  page = await freshDocument(context, page, appUrl, '#/commission')
  await expect(page.getByTestId('commission-resume-draft')).toBeEnabled()
  await page.getByTestId('commission-resume-draft').click()
  await expectEntry(page, unsavedEntry)
  await expectReference(page, initialWork)
  await expectContactDetails(page, { clientName: '', email: '' })
  const restoredPreview = await showPreview(page)
  assert.equal(await restoredPreview.inputValue(), copiedPreview, 'Restoring the updated draft reproduces the exact copied commission brief')
  await screenshot('08-updated-reference-restored.png')

  await page.getByTestId('commission-remove-work-reference').click()
  await expect(page.getByTestId('commission-work-reference')).toHaveCount(0)
  await expectEntry(page, unsavedEntry)
  const removedPreview = await showPreview(page)
  expectBrief(await removedPreview.inputValue(), unsavedEntry, null, initialWork)
  assert.equal(await storedDraft(page), replacementDraft, 'Removing a reference from the live form does not silently modify the saved draft')
  await screenshot('09-reference-removed.png')
  await page.getByTestId('commission-resume-draft').click()
  await expectEntry(page, unsavedEntry)
  await expectReference(page, initialWork)
  await page.getByTestId('commission-remove-work-reference').click()
  await page.getByTestId('commission-save-draft').click()
  const draftWithoutReference = await storedDraft(page)
  expectDraftReference(draftWithoutReference, unsavedEntry, null)

  page = await freshDocument(context, page, appUrl, '#/commission')
  await page.getByTestId('commission-resume-draft').click()
  await expectEntry(page, unsavedEntry)
  await expect(page.getByTestId('commission-work-reference')).toHaveCount(0)
  await page.getByTestId('commission-clear-draft').click()
  assert.equal(await storedDraft(page), null, 'The original clear-draft action removes the saved local draft')
  await expectEntry(page, unsavedEntry)
  await expect(page.getByTestId('commission-resume-draft')).toBeDisabled()
  await screenshot('10-draft-cleared-fields-kept.png')
  await page.reload({ waitUntil: 'domcontentloaded' })
  assert.equal(await storedDraft(page), null, 'A cleared draft does not reappear after reloading')
  await expect(page.getByTestId('commission-resume-draft')).toHaveCount(0)
  completedChecks.push('Updated reference restore, removal without data loss, restoration after removal, saved removal, and the original clear-draft behavior all remain functional')

  await delay(250)
  assert.deepEqual(consoleErrors, [], 'The real-browser flow produces zero console.error messages')
  assert.deepEqual(pageErrors, [], 'The real-browser flow produces zero uncaught page errors')
  assert.deepEqual(serverErrors, [], 'The real-browser flow produces zero HTTP 5xx responses')
} catch (error) {
  failure = error
  if (page && !page.isClosed()) {
    try {
      await screenshot('failure.png')
    } catch (screenshotError) {
      cleanupErrors.push(`Failure screenshot: ${screenshotError.message}`)
    }
  }
} finally {
  for (const [label, close] of [
    ['browser context', () => context?.close()],
    ['browser', () => browser?.close()],
    ['Vite server', () => stopServer(app?.server)],
    ['Chromium temp directory', async () => {
      if (originalTmpdir === undefined) delete process.env.TMPDIR
      else process.env.TMPDIR = originalTmpdir
      if (browserTemp) await rm(browserTemp, { recursive: true, force: true })
    }],
  ]) {
    try {
      await close()
    } catch (error) {
      cleanupErrors.push(`${label}: ${error.message}`)
    }
  }
  if (!failure && (consoleErrors.length || pageErrors.length || serverErrors.length || cleanupErrors.length)) {
    failure = new Error('The flow or cleanup produced browser, server, or cleanup errors; inspect result.json')
  }
  await writeFile(artifactPaths.viteOutput, app?.getOutput() || '', 'utf8')
  await writeFile(artifactPaths.result, `${JSON.stringify({
    status: failure ? 'failed' : 'passed',
    startedAt,
    finishedAt: new Date().toISOString(),
    evidenceDirectory,
    artifacts: {
      clipboardText: artifactPaths.clipboardText,
      viteOutput: artifactPaths.viteOutput,
      screenshots: screenshots.map(name => join(evidenceDirectory, name)),
      result: artifactPaths.result,
    },
    appUrl,
    browserPath,
    mockedNetwork: false,
    browserInstallAttempted: false,
    completedChecks,
    artworks: { initialWork, replacementWork },
    clipboardLength,
    screenshots,
    errors: { console: consoleErrors, page: pageErrors, http5xx: serverErrors, cleanup: cleanupErrors },
    failure: failure ? { message: failure.message, stack: failure.stack } : null,
    cleanup: { serverStopped: !app || app.server.exitCode !== null || app.server.signalCode !== null },
  }, null, 2)}\n`, 'utf8')
}

if (failure) {
  console.error(`Work-to-commission smoke failed. Evidence: ${evidenceDirectory}`)
  throw failure
}

console.log('Work-to-commission smoke passed: real artwork entry, explicit keep/replace choices, preserved current and saved fields, preview, actual clipboard, reference removal, and draft save/restore/clear verified.')
console.log('Browser console.error: 0. Uncaught page errors: 0. HTTP 5xx responses: 0. Vite and browser stopped.')
console.log(`Evidence: ${evidenceDirectory}`)
