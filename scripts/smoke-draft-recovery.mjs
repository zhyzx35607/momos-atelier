import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const appPath = '/momos-atelier/'
const storageKey = 'momo-journal-v2'
const draftStoragePrefix = 'momo-journal-local-draft-v1:'
const artifactDirectory = new URL('../docs/verification/local-draft-recovery/', import.meta.url)
const artifactPath = fileURLToPath(artifactDirectory)
const artifactNames = {
  aPrompt: 'a-恢复提示.png',
  aRestored: 'a-恢复后.png',
  bPrompt: 'b-恢复提示.png',
  bRestored: 'b-恢复后.png',
  cDiscardPrompt: 'c-放弃选择前.png',
  cDiscarded: 'c-放弃完成.png',
  result: '执行结果.json',
}
const entries = {
  a: {
    savedTitle: 'SMOKE-A-基础标题',
    savedMarkdown: 'SMOKE-A-基础正文',
    savedWordGoal: '10',
    draftTitle: 'SMOKE-A-未保存标题',
    draftMarkdown: 'SMOKE-A-刷新后恢复的未保存正文',
    draftWordGoal: '17',
  },
  b: {
    savedTitle: 'SMOKE-B-基础标题',
    savedMarkdown: 'SMOKE-B-基础正文',
    savedWordGoal: '20',
    draftTitle: 'SMOKE-B-未保存标题',
    draftMarkdown: 'SMOKE-B-独立保留的未保存正文',
    draftWordGoal: '27',
  },
  c: {
    savedTitle: 'SMOKE-C-放弃测试标题',
    savedMarkdown: 'SMOKE-C-正式保存正文',
    savedWordGoal: '30',
    draftTitle: 'SMOKE-C-准备放弃的标题',
    draftMarkdown: 'SMOKE-C-准备放弃的正文',
    draftWordGoal: '37',
  },
}

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke-draft-recovery.mjs\n启动临时 Vite 与 Chromium，验证日记编辑器按对象隔离、刷新恢复及放弃本地草稿。')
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
  server.stdout.setEncoding('utf8').on('data', chunk => { output += chunk })
  server.stderr.setEncoding('utf8').on('data', chunk => { output += chunk })
  return { server, getOutput: () => output }
}

async function waitForApp(url, server, getOutput) {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`Vite exited before starting.\n${getOutput()}`)
    try {
      const response = await fetch(url)
      if (response.ok) return
    } catch {}
    await delay(250)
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

async function formalStorage(page) {
  return page.evaluate(key => localStorage.getItem(key), storageKey)
}

async function localDraft(page, id) {
  const snapshot = await page.evaluate(key => localStorage.getItem(key), `${draftStoragePrefix}${id || 'new'}`)
  return snapshot ? JSON.parse(snapshot) : null
}

async function savedEntry(page, id) {
  const snapshot = await formalStorage(page)
  assert.ok(snapshot, 'The formal journal store exists in localStorage')
  const entry = JSON.parse(snapshot).find(item => item.id === id)
  assert.ok(entry, `Saved journal entry ${id} exists in localStorage`)
  return entry
}

async function expectDraftPrompt(page) {
  await expect(page.getByTestId('journal-draft-prompt')).toBeVisible()
  await expect(page.getByTestId('journal-draft-status')).toHaveText('草稿已保存在本机')
  await expect(page.getByTestId('restore-journal-draft')).toBeVisible()
  await expect(page.getByTestId('discard-journal-draft')).toBeVisible()
}

async function expectDraftSaved(page) {
  await expect(page.getByTestId('journal-draft-status')).toHaveText('草稿已保存在本机')
  await expect(page.getByTestId('journal-draft-prompt')).toHaveCount(0)
}

async function expectNoDraftPrompt(page) {
  await expect(page.getByTestId('journal-draft-prompt')).toHaveCount(0)
}

async function fillEntry(page, title, markdown, wordGoal) {
  await page.getByTestId('journal-title').fill(title)
  await page.getByTestId('journal-word-goal').fill(wordGoal)
  await page.getByTestId('journal-markdown').fill(markdown)
}

async function createSavedEntry(page, entry, appUrl) {
  await page.goto(`${appUrl}#/journal-editor`)
  await fillEntry(page, entry.savedTitle, entry.savedMarkdown, entry.savedWordGoal)
  await page.getByTestId('save-journal').click()
  await page.waitForURL(/#\/journal-editor\/local-[a-z0-9-]+$/)
  const id = new URL(page.url()).hash.split('/').at(-1)
  const stored = await savedEntry(page, id)
  assert.equal(stored.title, entry.savedTitle)
  assert.equal(stored.markdown, entry.savedMarkdown)
  assert.equal(stored.wordGoal, Number(entry.savedWordGoal))
  return id
}

async function enterUnsavedDraft(page, entry, id) {
  await fillEntry(page, entry.draftTitle, entry.draftMarkdown, entry.draftWordGoal)
  await expectDraftSaved(page)
  assert.deepEqual(await localDraft(page, id), {
    title: entry.draftTitle,
    markdown: entry.draftMarkdown,
    wordGoalInput: entry.draftWordGoal,
  }, `Draft for ${id} is stored locally with only the editable fields`)
}

async function expectEntryForm(page, entry, prefix = 'saved') {
  await expect(page.getByTestId('journal-title')).toHaveValue(entry[`${prefix}Title`])
  await expect(page.getByTestId('journal-markdown')).toHaveValue(entry[`${prefix}Markdown`])
  await expect(page.getByTestId('journal-word-goal')).toHaveValue(entry[`${prefix}WordGoal`])
}

let browser
let context
let serverProcess
let page
const browserConsoleErrors = []
const pageErrors = []
const http5xx = []
const result = {
  status: 'running',
  startedAt: new Date().toISOString(),
  entryIds: {},
  checks: [],
  screenshots: [],
  errors: { console: browserConsoleErrors, page: pageErrors, http5xx },
  evidence: {},
}

function recordCheck(name, detail) {
  result.checks.push({ name, status: 'passed', detail })
}

async function capture(name) {
  const filename = artifactNames[name]
  await page.screenshot({ path: `${artifactPath}/${filename}`, fullPage: true })
  result.screenshots.push(filename)
}

try {
  await mkdir(artifactPath, { recursive: true })
  const port = await unusedPort()
  const appUrl = `http://127.0.0.1:${port}${appPath}`
  const app = startApp(port)
  serverProcess = app.server
  await waitForApp(appUrl, app.server, app.getOutput)

  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  })
  context = await browser.newContext({ viewport: { width: 1280, height: 900 }, baseURL: appUrl })
  page = await context.newPage()
  page.on('console', message => {
    if (message.type() === 'error') browserConsoleErrors.push(message.text())
  })
  page.on('pageerror', error => pageErrors.push(error.stack || error.message))
  page.on('response', response => {
    if (response.status() >= 500) http5xx.push(`${response.status()} ${response.url()}`)
  })

  await page.goto(`${appUrl}#/journal-editor`)
  await page.getByTestId('language-selector').selectOption('zh-CN')
  await expectNoDraftPrompt(page)

  const entryAId = await createSavedEntry(page, entries.a, appUrl)
  result.entryIds.a = entryAId
  const entryBId = await createSavedEntry(page, entries.b, appUrl)
  result.entryIds.b = entryBId
  recordCheck('create-two-saved-entries', 'A、B 两篇手帐均先写入正式 localStorage。')

  await page.goto(`${appUrl}#/journal-editor/${entryAId}`)
  await expectEntryForm(page, entries.a)
  const formalBeforeDrafts = await formalStorage(page)
  await enterUnsavedDraft(page, entries.a, entryAId)
  assert.equal(await formalStorage(page), formalBeforeDrafts, 'Editing A without saving does not modify the formal journal store')
  recordCheck('a-unsaved-draft', 'A 的未保存变更已存为本机草稿，正式手帐存储保持不变。')

  await page.goto(`${appUrl}#/journal-editor/${entryBId}`)
  await expectNoDraftPrompt(page)
  await expectEntryForm(page, entries.b)
  await enterUnsavedDraft(page, entries.b, entryBId)
  assert.deepEqual(await localDraft(page, entryAId), {
    title: entries.a.draftTitle,
    markdown: entries.a.draftMarkdown,
    wordGoalInput: entries.a.draftWordGoal,
  }, 'B edits do not overwrite A’s local draft')
  assert.equal(await formalStorage(page), formalBeforeDrafts, 'Editing B without saving does not modify the formal journal store')
  recordCheck('isolated-unsaved-drafts', 'A 草稿不会出现在 B；A、B 草稿分别存在，且均未改动正式存储。')

  await page.goto(`${appUrl}#/journal-editor/${entryAId}`)
  await page.reload()
  await expectDraftPrompt(page)
  await capture('aPrompt')
  await page.getByTestId('restore-journal-draft').click()
  await expectEntryForm(page, entries.a, 'draft')
  await capture('aRestored')
  recordCheck('a-refresh-restore', '刷新 A 后手动选择恢复，标题、正文与目标均恢复到 A 草稿。')

  await page.getByTestId('save-journal').click()
  await expect(page.getByTestId('journal-save-status')).toContainText('已保存在此浏览器')
  const formalAfterASave = await formalStorage(page)
  const savedA = JSON.parse(formalAfterASave).find(entry => entry.id === entryAId)
  assert.ok(savedA, 'A remains the same formal journal object after saving its restored draft')
  assert.equal(savedA.title, entries.a.draftTitle)
  assert.equal(savedA.markdown, entries.a.draftMarkdown)
  assert.equal(savedA.wordGoal, Number(entries.a.draftWordGoal))
  assert.equal(await localDraft(page, entryAId), null, 'A’s local draft is removed after a successful formal save')
  await page.reload()
  await expectEntryForm(page, entries.a, 'draft')
  await expectNoDraftPrompt(page)
  recordCheck('a-save-and-reopen', '恢复后正式保存；重新打开值正确且不再显示旧草稿恢复提示。')

  await page.goto(`${appUrl}#/journal-editor/${entryBId}`)
  await expectDraftPrompt(page)
  await capture('bPrompt')
  await page.getByTestId('restore-journal-draft').click()
  await expectEntryForm(page, entries.b, 'draft')
  await capture('bRestored')
  const formalAfterBRestore = await formalStorage(page)
  assert.equal(formalAfterBRestore, formalAfterASave, 'A’s save does not overwrite B’s independent local draft or the formal store')
  recordCheck('b-draft-preserved-and-restored', '保存 A 后 B 草稿仍独立存在，并可恢复出 B 自己的值。')

  const entryCId = await createSavedEntry(page, entries.c, appUrl)
  result.entryIds.c = entryCId
  await page.goto(`${appUrl}#/journal-editor/${entryCId}`)
  await enterUnsavedDraft(page, entries.c, entryCId)
  const formalBeforeDiscard = await formalStorage(page)
  await page.reload()
  await expectDraftPrompt(page)
  await capture('cDiscardPrompt')
  await page.getByTestId('discard-journal-draft').click()
  await expectNoDraftPrompt(page)
  await expectEntryForm(page, entries.c)
  await capture('cDiscarded')
  const formalAfterDiscard = await formalStorage(page)
  assert.equal(formalAfterDiscard, formalBeforeDiscard, 'Discarding C’s local draft leaves the formal localStorage value byte-for-byte unchanged')
  assert.equal(await localDraft(page, entryCId), null, 'Discarding C’s draft removes only its local draft')
  result.evidence.discard = {
    formalStorageBefore: JSON.parse(formalBeforeDiscard),
    formalStorageAfter: JSON.parse(formalAfterDiscard),
    unchanged: formalBeforeDiscard === formalAfterDiscard,
  }
  recordCheck('discard-keeps-formal-entry', 'C 放弃未保存变更后恢复正式值，momo-journal-v2 内容逐字节不变。')

  assert.deepEqual(browserConsoleErrors, [], 'The smoke flow has no console.error messages')
  assert.deepEqual(pageErrors, [], 'The smoke flow has no page errors')
  assert.deepEqual(http5xx, [], 'The smoke flow has no HTTP 5xx responses')
  recordCheck('zero-browser-and-server-errors', 'console.error、pageerror 与 HTTP 5xx 均为零。')
  result.status = 'passed'
} catch (error) {
  result.status = 'failed'
  result.failure = { message: error.message, stack: error.stack }
  throw error
} finally {
  await context?.close()
  await browser?.close()
  await stopServer(serverProcess)
  result.finishedAt = new Date().toISOString()
  await mkdir(artifactPath, { recursive: true })
  await writeFile(`${artifactPath}/${artifactNames.result}`, `${JSON.stringify(result, null, 2)}\n`)
}

console.log(`本地草稿隔离与恢复烟测通过。执行结果：docs/verification/local-draft-recovery/${artifactNames.result}`)
