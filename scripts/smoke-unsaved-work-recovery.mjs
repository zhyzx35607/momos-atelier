import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdir, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect as playwrightExpect } from '@playwright/test'

const expect = playwrightExpect.configure({ timeout: 30_000 })
const root = fileURLToPath(new URL('../', import.meta.url))
const appPath = '/momos-atelier/'
const sourceId = 'cloud-tea'
const draftPrefix = 'momo-work-draft-v1:'
const originalStorageKey = 'momo-work-originals-v1'
const copyStorageKey = 'momo-work-duplicates-v1'
const evidenceDirectory = process.env.UNSAVED_WORK_EVIDENCE_DIR
  || join(process.env.TMPDIR || tmpdir(), 'unsaved-work-recovery')
const artifactNames = {
  originalPrompt: '原作恢复提示.png',
  originalRestored: '原作恢复后.png',
  copyPrompt: '副本恢复提示.png',
  copyDiscarded: '副本放弃后.png',
  storageError: '草稿存储不可用.png',
}
const originalDraft = {
  title: 'SMOKE 原作未保存标题',
  description: 'SMOKE 原作刷新后仍应恢复的描述。',
  palette: ['#246b78', '#d7a35b', '#fff6db', '#ef996f', '#b9d8b2'],
}
const copyDraft = {
  title: 'SMOKE 副本未保存标题',
  description: 'SMOKE 副本的独立未保存描述。',
  palette: ['#385e8d', '#e2b74f', '#fff1d1', '#ba695f', '#8ebca3'],
}

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke-unsaved-work-recovery.mjs\n启动临时 Vite 与本机 Playwright Chromium，从首页进入作品集，验证原作与副本草稿隔离、立即保存、刷新及关闭重开恢复、放弃、正式保存清理和存储失败提示。截图、日志与运行证据写入 $TMPDIR/unsaved-work-recovery；可用 CHROMIUM_PATH 指定现有 Chromium。')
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
  const captureOutput = chunk => { output = (output + chunk).slice(-16_000) }
  server.stdout.setEncoding('utf8').on('data', captureOutput)
  server.stderr.setEncoding('utf8').on('data', captureOutput)
  return { server, getOutput: () => output }
}

async function waitForApp(url, server, getOutput) {
  let startupError
  server.once('error', error => { startupError = error })
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (startupError) throw new Error(`Unable to start Vite.\n${startupError.message}`)
    if (server.exitCode !== null || server.signalCode !== null) {
      throw new Error(`Vite exited before starting.\n${getOutput()}`)
    }
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(2_000) })).ok) return
    } catch {}
    await delay(200)
  }
  throw new Error(`Vite did not become reachable at ${url}.\n${getOutput()}`)
}

async function stopServer(server) {
  if (!server || server.exitCode !== null || server.signalCode !== null) return
  const exited = new Promise(resolve => server.once('exit', resolve))
  server.kill('SIGTERM')
  const stopped = await Promise.race([exited.then(() => true), delay(2_000).then(() => false)])
  if (!stopped) {
    server.kill('SIGKILL')
    await exited
  }
}

async function readLocalStorage(page, key) {
  return page.evaluate(storageKey => localStorage.getItem(storageKey), key)
}

async function readDraft(page, id) {
  const value = await readLocalStorage(page, `${draftPrefix}${id}`)
  return value === null ? null : JSON.parse(value)
}

async function editorSnapshot(editor) {
  const artwork = editor.locator('svg.work-art').first()
  return {
    title: await editor.getByTestId('work-copy-title').inputValue(),
    description: await editor.getByTestId('work-copy-description').inputValue(),
    palette: await editor.locator('input[data-testid^="work-copy-color-"]').evaluateAll(inputs => inputs.map(input => input.value)),
    paint: await artwork.evaluate(element => Array.from(element.querySelectorAll('*'), shape =>
      Array.from(shape.attributes)
        .filter(attribute => ['fill', 'stroke', 'stop-color'].includes(attribute.name) && !attribute.value.startsWith('url('))
        .map(attribute => [attribute.name, attribute.value.toLowerCase()])
        .sort(([firstName], [secondName]) => firstName.localeCompare(secondName))
    ).filter(attributes => attributes.length)),
  }
}

async function expectDraftValues(editor, fields) {
  await expect(editor.getByTestId('work-copy-title')).toHaveValue(fields.title)
  await expect(editor.getByTestId('work-copy-description')).toHaveValue(fields.description)
  for (const [index, color] of fields.palette.entries()) {
    await expect(editor.getByTestId(`work-copy-color-${index}`)).toHaveValue(color)
  }
}

async function enterFields(editor, fields) {
  await editor.getByTestId('work-copy-description').fill(fields.description)
  for (const [index, color] of fields.palette.entries()) {
    await editor.getByTestId(`work-copy-color-${index}`).fill(color)
  }
  await editor.getByTestId('work-copy-title').fill(fields.title)
}

async function expectStoredDraft(page, id, fields) {
  await expect.poll(() => readDraft(page, id)).toEqual(expect.objectContaining({
    workId: id,
    ...fields,
  }))
  const draft = await readDraft(page, id)
  assert.ok(Number.isFinite(Date.parse(draft.updatedAt)), 'The draft has a valid saved timestamp')
  assert.equal(new Date(draft.updatedAt).toISOString(), draft.updatedAt, 'The draft timestamp uses ISO format')
  return draft
}

async function expectRecoveryPrompt(page, id, expectedArtworkTitle) {
  const recovery = page.getByTestId('work-draft-recovery')
  await expect(recovery).toBeVisible()
  await expect(recovery).toContainText('发现未保存的作品草稿')
  await expect(recovery).toContainText(expectedArtworkTitle)
  await expect(recovery.getByTestId('work-draft-restore')).toBeVisible()
  await expect(recovery.getByTestId('work-draft-discard')).toBeVisible()
  const draft = await readDraft(page, id)
  assert.ok(draft, `The ${id} recovery prompt corresponds to a persisted draft`)
  await expect(recovery.locator('time')).toHaveAttribute('datetime', draft.updatedAt)
  await expect(recovery.locator('time')).toContainText(new Date(draft.updatedAt).toLocaleString('zh-CN'))
}

let browser
let context
let serverProcess
let page
let appOutput = ''
let failure
let originalFormalBefore
let copiesFormalAfterClone
let originalDraftTimestamp
let copyId
const browserConsoleErrors = []
const pageErrors = []
const http5xx = []
const result = {
  status: 'running',
  startedAt: new Date().toISOString(),
  head_sha: null,
  commit: null,
  sourceId,
  copyId: null,
  checks: [],
  screenshots: [],
  errors: { console: browserConsoleErrors, page: pageErrors, http5xx },
  evidenceDirectory,
}
const logLines = []

function log(message) {
  logLines.push(message)
  console.log(message)
}

function recordCheck(name, detail) {
  result.checks.push({ name, status: 'passed', detail })
  log(`PASS ${name}: ${detail}`)
}

async function capture(name, target = page) {
  const filename = artifactNames[name]
  const screenshotPath = join(evidenceDirectory, filename)
  await target.screenshot({ path: screenshotPath, fullPage: true })
  const screenshotStats = await stat(screenshotPath)
  assert.ok(screenshotStats.size > 0, `The ${filename} screenshot is not empty`)
  result.screenshots.push(filename)
}

async function visitGallery(pageToUse, appUrl) {
  await pageToUse.goto(appUrl, { waitUntil: 'domcontentloaded' })
  const navigation = pageToUse.getByRole('navigation', { name: '主导航' })
  await navigation.getByRole('link', { name: '作品集', exact: true }).click()
  await pageToUse.waitForURL(/#\/works(?:\?|$)/)
}

async function newSmokePage(browserContext) {
  const smokePage = await browserContext.newPage()
  smokePage.setDefaultTimeout(30_000)
  smokePage.setDefaultNavigationTimeout(60_000)
  return smokePage
}

async function openEditorFromGallery(pageToUse, id) {
  const card = pageToUse.locator(`.wall-item[data-testid="work-card-${id}"]`)
  await expect(card).toBeVisible()
  await card.getByTestId('work-edit').click()
  await pageToUse.waitForURL(new RegExp(`#\\/works\\/${id}\\/edit$`))
  const editor = pageToUse.getByTestId('work-copy-editor')
  await expect(editor).toBeVisible()
  return editor
}

try {
  await mkdir(evidenceDirectory, { recursive: true })
  result.head_sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
  result.commit = result.head_sha
  const port = await unusedPort()
  const appUrl = `http://127.0.0.1:${port}${appPath}`
  const app = startApp(port)
  serverProcess = app.server
  await waitForApp(appUrl, app.server, app.getOutput)

  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  })
  context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  await context.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await context.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 200, body: '' }))
  context.on('page', openPage => {
    openPage.on('pageerror', error => pageErrors.push(error.stack || error.message))
    openPage.on('console', message => {
      if (message.type() === 'error') browserConsoleErrors.push(message.text())
    })
  })
  context.on('response', response => {
    if (response.status() >= 500) http5xx.push(`${response.status()} ${response.url()}`)
  })
  page = await newSmokePage(context)

  await visitGallery(page, appUrl)
  const sourceCard = page.locator(`.wall-item[data-testid="work-card-${sourceId}"]`)
  await expect(sourceCard).toBeVisible()
  await sourceCard.getByTestId('work-edit').click()
  await page.waitForURL(new RegExp(`#\\/works\\/${sourceId}\\/edit$`))
  const editor = page.getByTestId('work-copy-editor')
  await expect(editor).toBeVisible()
  const originalSavedFields = await editorSnapshot(editor)
  originalFormalBefore = await readLocalStorage(page, originalStorageKey)
  const copyStorageBefore = await readLocalStorage(page, copyStorageKey)

  await enterFields(editor, originalDraft)
  await expect(editor.getByTestId('work-draft-status')).toBeVisible()
  const originalStoredDraft = await expectStoredDraft(page, sourceId, originalDraft)
  originalDraftTimestamp = originalStoredDraft.updatedAt
  assert.equal(await readLocalStorage(page, originalStorageKey), originalFormalBefore, 'Typing an original draft does not update formal original storage')
  assert.equal(await readLocalStorage(page, copyStorageKey), copyStorageBefore, 'Typing an original draft does not update formal copy storage')
  recordCheck('original-immediate-draft-write', '所有字段及最后输入的标题值立即写入原作独立草稿键，正式存储不变')

  await page.close()
  page = await newSmokePage(context)
  await visitGallery(page, appUrl)
  const reopenedOriginalEditor = await openEditorFromGallery(page, sourceId)
  await expectRecoveryPrompt(page, sourceId, originalSavedFields.title)
  await capture('originalPrompt')
  await expectDraftValues(reopenedOriginalEditor, originalSavedFields)
  await reopenedOriginalEditor.getByTestId('work-draft-restore').click()
  await expect(reopenedOriginalEditor.getByTestId('work-draft-recovery')).toHaveCount(0)
  await expectDraftValues(reopenedOriginalEditor, originalDraft)
  const restoredOriginalSnapshot = await editorSnapshot(reopenedOriginalEditor)
  await capture('originalRestored')
  assert.equal(restoredOriginalSnapshot.paint.length > 0, true, 'The restored palette is rendered in the SVG preview')
  await expectStoredDraft(page, sourceId, originalDraft)
  assert.equal(await readLocalStorage(page, originalStorageKey), originalFormalBefore, 'Restoring a draft leaves the saved original unchanged')
  recordCheck('original-close-reopen-recovery', '关闭原浏览器标签页并新开标签后显示作品名与 ISO 时间；恢复字段及 SVG 调色预览一致')

  await page.reload({ waitUntil: 'domcontentloaded' })
  const reloadedEditor = page.getByTestId('work-copy-editor')
  await expect(reloadedEditor).toBeVisible()
  await expectRecoveryPrompt(page, sourceId, originalSavedFields.title)
  await reloadedEditor.getByTestId('work-draft-restore').click()
  await expectDraftValues(reloadedEditor, originalDraft)
  assert.deepEqual(await editorSnapshot(reloadedEditor), restoredOriginalSnapshot, 'Refreshing and restoring keeps all editable fields and SVG paint identical')
  await expectStoredDraft(page, sourceId, originalDraft)
  await reloadedEditor.getByTestId('work-copy-close').click()
  await page.waitForURL(/#\/works(?:\?|$)/)
  const reopenedAgain = await openEditorFromGallery(page, sourceId)
  await expectRecoveryPrompt(page, sourceId, originalSavedFields.title)
  await reopenedAgain.getByTestId('work-draft-restore').click()
  await expectDraftValues(reopenedAgain, originalDraft)
  await expectStoredDraft(page, sourceId, originalDraft)
  recordCheck('original-refresh-recovery', '整页刷新和再次关闭重开后仍可恢复同一份原作草稿')

  await reopenedAgain.getByTestId('work-copy-close').click()
  await page.waitForURL(/#\/works(?:\?|$)/)
  const sourceCardForCopy = page.locator(`.wall-item[data-testid="work-card-${sourceId}"]`)
  await sourceCardForCopy.click()
  const lightbox = page.getByTestId('work-lightbox')
  await expect(lightbox).toBeVisible()
  await lightbox.getByTestId('work-detail-copy').click()
  await page.waitForURL(/#\/works\/work-copy-[^/]+\/edit$/)
  copyId = new URL(page.url()).hash.split('/').at(-2)
  result.copyId = copyId
  const copyEditor = page.getByTestId('work-copy-editor')
  await expect(copyEditor).toBeVisible()
  const copySavedFields = await editorSnapshot(copyEditor)
  copiesFormalAfterClone = await readLocalStorage(page, copyStorageKey)
  assert.ok(copiesFormalAfterClone, 'Creating the copy writes its formal base record')

  await enterFields(copyEditor, copyDraft)
  await expect(copyEditor.getByTestId('work-draft-status')).toBeVisible()
  await expectStoredDraft(page, copyId, copyDraft)
  await expectStoredDraft(page, sourceId, originalDraft)
  assert.equal(await readLocalStorage(page, originalStorageKey), originalFormalBefore, 'Editing a copy draft does not update formal original storage')
  assert.equal(await readLocalStorage(page, copyStorageKey), copiesFormalAfterClone, 'Editing a copy draft does not update the formal copy record')
  recordCheck('copy-draft-isolation', '副本草稿使用独立 ID；原作草稿与原作/副本正式内容均未改变')

  await page.close()
  page = await newSmokePage(context)
  await visitGallery(page, appUrl)
  const reopenedCopyEditor = await openEditorFromGallery(page, copyId)
  await expectRecoveryPrompt(page, copyId, copySavedFields.title)
  await capture('copyPrompt')
  await expectDraftValues(reopenedCopyEditor, copySavedFields)

  await reopenedCopyEditor.getByTestId('work-draft-restore').click()
  await expect(reopenedCopyEditor.getByTestId('work-draft-recovery')).toHaveCount(0)
  await expectDraftValues(reopenedCopyEditor, copyDraft)
  await expectStoredDraft(page, copyId, copyDraft)
  await expectStoredDraft(page, sourceId, originalDraft)
  assert.equal(await readLocalStorage(page, originalStorageKey), originalFormalBefore, 'Restoring a copy draft does not modify formal original storage')
  assert.equal(await readLocalStorage(page, copyStorageKey), copiesFormalAfterClone, 'Restoring a copy draft does not modify its formal copy record')
  recordCheck('copy-close-reopen-recovery', '关闭副本标签页并新开标签后恢复副本草稿，原作草稿及正式版本保持独立')

  await page.close()
  page = await newSmokePage(context)
  await visitGallery(page, appUrl)
  const reopenedCopyForDiscard = await openEditorFromGallery(page, copyId)
  await expectRecoveryPrompt(page, copyId, copySavedFields.title)
  await reopenedCopyForDiscard.getByTestId('work-draft-discard').click()
  await expect(reopenedCopyForDiscard.getByTestId('work-draft-recovery')).toHaveCount(0)
  await expectDraftValues(reopenedCopyForDiscard, copySavedFields)
  await expect(reopenedCopyForDiscard.getByTestId('work-draft-status')).toHaveCount(0)
  assert.equal(await readDraft(page, copyId), null, 'Discard removes only the copy draft')
  await expectStoredDraft(page, sourceId, originalDraft)
  assert.equal(await readLocalStorage(page, originalStorageKey), originalFormalBefore, 'Discarding the copy draft preserves formal original storage')
  assert.equal(await readLocalStorage(page, copyStorageKey), copiesFormalAfterClone, 'Discarding the copy draft preserves the formal copy record')
  await capture('copyDiscarded')
  recordCheck('copy-discard-isolation', '放弃仅删除副本草稿并恢复副本正式字段，原作草稿保留')

  await reopenedCopyForDiscard.getByTestId('work-copy-close').click()
  await page.waitForURL(/#\/works(?:\?|$)/)
  const editorBeforeSave = await openEditorFromGallery(page, sourceId)
  await expectRecoveryPrompt(page, sourceId, originalSavedFields.title)
  await editorBeforeSave.getByTestId('work-draft-restore').click()
  await expectDraftValues(editorBeforeSave, originalDraft)
  await editorBeforeSave.getByTestId('work-copy-save').click()
  await expect(editorBeforeSave.getByRole('status')).toContainText('作品已保存')
  assert.equal(await readDraft(page, sourceId), null, 'Formal save clears the original draft')
  assert.equal(await readLocalStorage(page, copyStorageKey), copiesFormalAfterClone, 'Saving the original does not modify the formal copy')
  const originalFormalAfterSave = await readLocalStorage(page, originalStorageKey)
  assert.ok(originalFormalAfterSave)
  const savedOriginal = JSON.parse(originalFormalAfterSave).find(work => work.id === sourceId)
  assert.ok(savedOriginal, 'The original work was updated in its formal store')
  assert.equal(savedOriginal.title, originalDraft.title)
  assert.equal(savedOriginal.desc, originalDraft.description)
  assert.deepEqual(savedOriginal.palette, originalDraft.palette)
  await editorBeforeSave.getByTestId('work-copy-close').click()
  await page.waitForURL(/#\/works(?:\?|$)/)
  const editorAfterSave = await openEditorFromGallery(page, sourceId)
  await expect(editorAfterSave.getByTestId('work-draft-recovery')).toHaveCount(0)
  await expectDraftValues(editorAfterSave, originalDraft)
  recordCheck('formal-save-clears-draft', '正式保存更新原作并清除草稿；重新进入不再提示旧草稿，副本记录不变')

  const blockedPage = await newSmokePage(context)
  await blockedPage.addInitScript(prefix => {
    const originalSetItem = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith(prefix)) throw new DOMException('Local draft storage blocked by smoke test', 'QuotaExceededError')
      return originalSetItem.call(this, key, value)
    }
  }, draftPrefix)
  await blockedPage.goto(`${appUrl}#/works/${sourceId}/edit`, { waitUntil: 'domcontentloaded' })
  const blockedEditor = blockedPage.getByTestId('work-copy-editor')
  await expect(blockedEditor).toBeVisible()
  const formalOriginalBeforeStorageFailure = await readLocalStorage(blockedPage, originalStorageKey)
  const formalCopiesBeforeStorageFailure = await readLocalStorage(blockedPage, copyStorageKey)
  await blockedEditor.getByTestId('work-copy-title').fill(`${originalDraft.title} 无法写入`)
  const draftError = blockedEditor.getByTestId('work-draft-error')
  await expect(draftError).toBeVisible()
  await expect(draftError).toContainText('最新修改未能保存为本机草稿')
  await expect(draftError).toContainText('可能无法恢复')
  assert.equal(await readDraft(blockedPage, sourceId), null, 'The blocked write does not create a false-success draft')
  assert.equal(await readLocalStorage(blockedPage, originalStorageKey), formalOriginalBeforeStorageFailure, 'A blocked draft write does not modify the formal original')
  assert.equal(await readLocalStorage(blockedPage, copyStorageKey), formalCopiesBeforeStorageFailure, 'A blocked draft write does not modify formal copies')
  await capture('storageError', blockedPage)
  recordCheck('storage-failure-warning', '拦截草稿 setItem 后出现明确的可能丢失警告，正式存储保持不变')

  assert.deepEqual(browserConsoleErrors, [], 'The flow should not produce browser console errors')
  assert.deepEqual(pageErrors, [], 'The flow should not produce page errors')
  assert.deepEqual(http5xx, [], 'The flow should not produce HTTP 5xx responses')
  result.status = 'passed'
  log('Browser console errors: 0. Page errors: 0. HTTP 5xx responses: 0.')
  log(`Evidence directory: ${evidenceDirectory}`)
} catch (error) {
  failure = error
  result.status = 'failed'
  result.failure = error.stack || error.message
  result.viteOutput = appOutput
  if (browserConsoleErrors.length) console.error('Browser console errors:', browserConsoleErrors.join('\n'))
  if (pageErrors.length) console.error('Page errors:', pageErrors.join('\n'))
  if (http5xx.length) console.error('HTTP 5xx responses:', http5xx.join('\n'))
  if (serverProcess && typeof serverProcess._smokeOutput === 'string') result.viteOutput = serverProcess._smokeOutput
  console.error(error)
} finally {
  try {
    await context?.close()
  } finally {
    try {
      await browser?.close()
    } finally {
      await stopServer(serverProcess)
    }
  }
  result.finishedAt = new Date().toISOString()
  result.runtime = {
    chromiumPath: process.env.CHROMIUM_PATH || 'Playwright default executable',
    originalFormalBefore,
    originalDraftTimestamp,
    formalCopyAfterClone: copiesFormalAfterClone,
    tempViteOutput: serverProcess?.getOutput?.() || appOutput,
  }
  try {
    await mkdir(evidenceDirectory, { recursive: true })
    log(`status=${result.status}`)
    log(`head_sha=${result.head_sha || 'unknown'}`)
    log(`checks_passed=${result.checks.length}`)
    for (const check of result.checks) log(`CHECK ${check.status.toUpperCase()} ${check.name}`)
    log(`screenshots=${result.screenshots.length}`)
    for (const filename of result.screenshots) log(`SCREENSHOT present ${filename}`)
    log(`Evidence directory: ${evidenceDirectory}`)
    await writeFile(join(evidenceDirectory, '执行结果.json'), `${JSON.stringify(result, null, 2)}\n`)
    if (failure) logLines.push(`FAIL ${failure.stack || failure.message}`)
    await writeFile(join(evidenceDirectory, 'smoke.log'), `${logLines.join('\n')}\n`)
  } catch (artifactError) {
    console.error(`Could not write smoke evidence: ${artifactError.stack || artifactError.message}`)
    if (!failure) failure = artifactError
  }
}

if (failure) process.exitCode = 1
