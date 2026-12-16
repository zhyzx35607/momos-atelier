import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const appPath = '/momos-atelier/'
const title = '草稿字数目标检查'
const initialWordGoal = 10
const drafts = [
  { markdown: '# 今天画画\n\nhello世界', wordCount: 7, wordGoal: initialWordGoal, progress: 70 },
  { markdown: '字'.repeat(199), wordCount: 199, wordGoal: 200, progress: 99 },
]

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke_draft_word_goal.mjs\n启动临时 Vite 服务，并在 Chromium 中验证日记草稿的字数目标。')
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

async function expectProgress(progress, draft) {
  await expect(progress).toContainText(`${draft.wordCount} / ${draft.wordGoal}`)
  await expect(progress).toContainText(`${draft.progress}%`)
  const progressBar = progress.getByRole('progressbar')
  await expect(progressBar).toHaveAttribute('aria-valuenow', String(draft.wordCount))
  await expect(progressBar).toHaveAttribute('aria-valuemax', String(draft.wordGoal))
}

let browser
let context
let serverProcess

try {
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
  const page = await context.newPage()
  const browserErrors = []
  const serverErrors = []
  page.on('console', message => {
    if (message.type() === 'error') browserErrors.push(message.text())
  })
  page.on('pageerror', error => browserErrors.push(error.stack || error.message))
  page.on('response', response => {
    if (response.status() >= 500) serverErrors.push(`${response.status()} ${response.url()}`)
  })

  await page.goto(`${appUrl}#/journal-editor`)
  await page.getByTestId('language-selector').selectOption('en-US')
  await page.getByTestId('journal-word-goal').fill(String(initialWordGoal))
  await page.getByTestId('journal-title').fill(title)

  const wordCount = page.getByTestId('journal-word-count')
  const progress = page.getByTestId('journal-word-progress')
  await page.getByTestId('journal-markdown').fill('hello世界')
  await expect(wordCount).toHaveText('Current word count：3')
  await expectProgress(progress, { wordCount: 3, wordGoal: initialWordGoal, progress: 30 })

  let entryId
  for (const draft of drafts) {
    await page.getByTestId('journal-word-goal').fill(String(draft.wordGoal))
    await page.getByTestId('journal-markdown').fill(draft.markdown)
    await expect(wordCount).toHaveText(`Current word count：${draft.wordCount}`)
    await expectProgress(progress, draft)

    await page.getByTestId('save-journal').click()
    await page.waitForURL(/#\/journal-editor\/local-[a-z0-9-]+$/)
    const savedEntryId = new URL(page.url()).hash.split('/').at(-1)
    if (entryId) assert.equal(savedEntryId, entryId, 'Editing updates the same saved draft')
    entryId = savedEntryId
    const journalSnapshot = await page.evaluate(() => localStorage.getItem('momo-journal-v2'))
    assert.ok(journalSnapshot, 'The draft is persisted in the browser localStorage')
    const savedEntry = JSON.parse(journalSnapshot).find(entry => entry.id === entryId)
    assert.ok(savedEntry, 'The saved draft can be read from the journal store')
    assert.equal(savedEntry.wordGoal, draft.wordGoal, 'The target is saved with the draft')
    assert.equal(savedEntry.markdown, draft.markdown, 'The current draft body is saved unchanged')

    await page.reload()
    await page.getByRole('link', { name: 'Journal', exact: true }).click()
    await expect(page).toHaveURL(/#\/blog$/)
    await page.locator('.journal a.entry').filter({ hasText: title }).click()
    await expect(page).toHaveURL(new RegExp(`#\\/blog\\/${entryId}$`))
    await expectProgress(page.getByTestId('journal-reading-word-progress'), draft)
    await page.getByRole('link', { name: 'Edit entry', exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`#\\/journal-editor\\/${entryId}$`))
    await expect(page.getByTestId('journal-word-goal')).toHaveValue(String(draft.wordGoal))
    await expect(page.getByTestId('journal-title')).toHaveValue(title)
    await expect(page.getByTestId('journal-markdown')).toHaveValue(draft.markdown)
    await expect(wordCount).toHaveText(`Current word count：${draft.wordCount}`)
    await expectProgress(progress, draft)
  }

  const targetDraft = drafts.at(-1)
  const completedDraft = { ...targetDraft, markdown: `${targetDraft.markdown}字`, wordCount: 200, progress: 100 }
  await page.getByTestId('journal-markdown').fill(completedDraft.markdown)
  await expect(wordCount).toHaveText('Current word count：200')
  await expectProgress(progress, completedDraft)
  await page.getByTestId('save-journal').click()
  await expect(page.getByTestId('journal-save-status')).toContainText('Saved in this browser')
  await page.reload()
  await expect(page.getByTestId('journal-word-goal')).toHaveValue('200')
  await expect(page.getByTestId('journal-markdown')).toHaveValue(completedDraft.markdown)
  await expect(wordCount).toHaveText('Current word count：200')
  await expectProgress(page.getByTestId('journal-word-progress'), completedDraft)

  await page.getByTestId('journal-word-goal').fill('')
  await page.getByTestId('save-journal').click()
  await expect(page.getByTestId('journal-save-status')).toContainText('Saved in this browser')
  await page.reload()
  await expect(page.getByTestId('journal-word-goal')).toHaveValue('')
  await expect(wordCount).toHaveText('Current word count：200')
  await expect(page.getByTestId('journal-word-progress')).toHaveCount(0)

  await page.getByRole('link', { name: 'Journal', exact: true }).click()
  await expect(page).toHaveURL(/#\/blog$/)
  await page.locator('.journal a.entry').filter({ hasText: title }).click()
  await expect(page).toHaveURL(new RegExp(`#\\/blog\\/${entryId}$`))
  await expect(page.getByTestId('journal-reading-word-status')).toContainText('Current word count：200')
  await expect(page.getByTestId('journal-reading-word-progress')).toHaveCount(0)

  assert.deepEqual(browserErrors, [], 'The browser reports no console.error or pageerror events')
  assert.deepEqual(serverErrors, [], 'The app responds with no HTTP 5xx errors')
  console.log('草稿字数目标 smoke 测试通过：已验证中英混排、199/200 与 100% 边界、保存刷新恢复，以及清除目标后计数保留。')
} finally {
  await context?.close()
  await browser?.close()
  await stopServer(serverProcess)
}
