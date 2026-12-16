import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const storageKey = 'momo-journal-v2'
const appPath = '/momos-atelier/'
const beforeTitle = '修订差异冒烟手帐'
const afterTitle = '修订差异冒烟手帐 · 标题更新'
const beforeDelete = 'DELETE_MARKER_旧内容'
const beforeRewrite = 'REWRITE_MARKER_旧写法'
const afterRewrite = 'REWRITE_MARKER_新写法'
const afterAdd = 'ADD_MARKER_新增内容'
const beforeMarkdown = [
  '## 保留段落',
  '这句话在两个版本中都保持不变。',
  `待删除：${beforeDelete}`,
  '锚点一：保留。',
  `改写前：${beforeRewrite}`,
  '锚点二：保留。',
  '结尾：仍然相同。',
].join('\n')
const afterMarkdown = [
  '## 保留段落',
  '这句话在两个版本中都保持不变。',
  '锚点一：保留。',
  `改写后：${afterRewrite}`,
  `新增：${afterAdd}`,
  '锚点二：保留。',
  '结尾：仍然相同。',
].join('\n')

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke_revision_diff.mjs\n启动临时 Vite 与 Chromium，验证手帐已保存版本差异及本地原文不变。')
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
    } catch { /* Vite is still starting. */ }
    await delay(250)
  }
  throw new Error(`Vite did not become reachable at ${url}.\n${getOutput()}`)
}

async function stopServer(server) {
  if (!server || server.exitCode !== null) return
  const exited = new Promise(resolve => server.once('exit', resolve))
  server.kill('SIGTERM')
  await Promise.race([exited, delay(2_000)])
  if (server.exitCode === null) {
    server.kill('SIGKILL')
    await exited
  }
}

let browser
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
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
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
  await page.getByTestId('language-selector').selectOption('zh-CN')

  await page.getByTestId('journal-title').fill(beforeTitle)
  await page.getByTestId('journal-markdown').fill(beforeMarkdown)
  await page.getByTestId('save-journal').click()
  await page.waitForURL(/#\/journal-editor\/local-[a-z0-9-]+$/)
  const entryId = new URL(page.url()).hash.split('/').at(-1)

  await page.getByTestId('journal-title').fill(afterTitle)
  await page.getByTestId('journal-markdown').fill(afterMarkdown)
  await page.getByTestId('save-journal').click()

  const comparison = page.getByTestId('journal-version-comparison')
  const versionA = comparison.getByTestId('journal-version-a')
  const versionB = comparison.getByTestId('journal-version-b')
  await expect(versionA.locator('option')).toHaveCount(2)
  await expect(versionB.locator('option')).toHaveCount(2)
  await expect(comparison.getByTestId('journal-version-diff')).toBeVisible()

  const journalSnapshot = await page.evaluate(key => localStorage.getItem(key), storageKey)
  assert.ok(journalSnapshot, 'The journal revisions are persisted in localStorage')
  const persistedEntry = JSON.parse(journalSnapshot).find(entry => entry.id === entryId)
  assert.ok(persistedEntry, 'The created journal entry is persisted')
  assert.equal(persistedEntry.versions.length, 2, 'The entry stores both saved revisions')
  assert.deepEqual(persistedEntry.versions.map(version => version.markdown), [beforeMarkdown, afterMarkdown], 'Both saved markdown bodies are preserved exactly')
  assert.deepEqual(persistedEntry.versions.map(version => version.title), [beforeTitle, afterTitle], 'Both saved titles are preserved exactly')

  const diff = comparison.getByTestId('journal-version-diff')
  await expect(diff.locator('.diff-deleted')).toContainText(beforeDelete)
  await expect(diff.locator('.diff-rewritten')).toContainText(beforeRewrite)
  await expect(diff.locator('.diff-rewritten')).toContainText(afterRewrite)
  await expect(diff.locator('.diff-rewritten')).toContainText(beforeTitle)
  await expect(diff.locator('.diff-rewritten')).toContainText(afterTitle)
  await expect(diff.locator('.diff-added')).toContainText(afterAdd)

  await versionA.selectOption('1')
  await versionB.selectOption('1')
  await expect(comparison.getByTestId('journal-version-diff-message')).toHaveText('这两个已保存版本没有文字差异。')
  await versionB.selectOption('2')
  await expect(diff.locator('.diff-deleted')).toContainText(beforeDelete)
  await expect(diff.locator('.diff-rewritten')).toContainText(beforeRewrite)
  await expect(diff.locator('.diff-rewritten')).toContainText(afterRewrite)
  await expect(diff.locator('.diff-rewritten')).toContainText(beforeTitle)
  await expect(diff.locator('.diff-rewritten')).toContainText(afterTitle)
  await expect(diff.locator('.diff-added')).toContainText(afterAdd)

  const storageAfterDiff = await page.evaluate(key => localStorage.getItem(key), storageKey)
  assert.equal(storageAfterDiff, journalSnapshot, 'Opening and changing the diff does not mutate the stored revision bytes')
  assert.deepEqual(browserErrors, [], 'The journal revision workflow has no browser console or page errors')
  assert.deepEqual(serverErrors, [], 'The journal revision workflow has no HTTP 5xx responses')

  await context.close()
  console.log('手帐版本差异冒烟通过：已验证新增、删除、改写、无差异提示及本地版本原文不变。')
} finally {
  await browser?.close()
  await stopServer(serverProcess)
}
