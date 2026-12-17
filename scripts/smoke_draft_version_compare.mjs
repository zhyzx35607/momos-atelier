import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const storageKey = 'momo-journal-v2'
const appPath = '/momos-atelier/'
const title = '稿件版本比较冒烟'
const beforeDelete = 'SMOKE_DELETE_待删除句'
const beforeRewrite = 'SMOKE_REWRITE_修改前句'
const afterRewrite = 'SMOKE_REWRITE_修改后句'
const afterAdd = 'SMOKE_ADD_新增句'
const beforeMarkdown = [
  '## 保留段落',
  '两版都保留这句话。',
  beforeDelete,
  '锚点一：不变。',
  beforeRewrite,
  '锚点二：不变。',
  '结尾：不变。',
].join('\n')
const afterMarkdown = [
  '## 保留段落',
  '两版都保留这句话。',
  '锚点一：不变。',
  afterRewrite,
  afterAdd,
  '锚点二：不变。',
  '结尾：不变。',
].join('\n')

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke_draft_version_compare.mjs\n启动临时 Vite 与 Chromium，验证同一手帐的已保存版本差异和返回编辑。')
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
    } catch {}
    await delay(250)
  }
  throw new Error(`Vite did not become reachable at ${url}.\n${getOutput()}`)
}

async function stopServer(server) {
  if (!server || server.exitCode !== null) return
  const exited = new Promise(resolve => server.once('exit', resolve))
  server.kill('SIGTERM')
  const stopped = await Promise.race([exited.then(() => true), delay(2_000).then(() => false)])
  if (!stopped) {
    server.kill('SIGKILL')
    await exited
  }
}

async function expectDiff(diff) {
  const changes = [
    { kind: 'deleted', before: beforeDelete, after: '' },
    { kind: 'rewritten', before: beforeRewrite, after: afterRewrite },
    { kind: 'added', before: '', after: afterAdd },
  ]
  for (const change of changes) {
    const article = diff.locator(`.diff-${change.kind} article`).filter({ hasText: change.before || change.after })
    await expect(article).toHaveCount(1)
    const before = article.getByTestId('journal-diff-before')
    const after = article.getByTestId('journal-diff-after')
    await expect(before).toBeVisible()
    await expect(after).toBeVisible()
    const beforeContent = await before.locator('pre').allTextContents()
    const afterContent = await after.locator('pre').allTextContents()
    assert.deepEqual(beforeContent, change.before ? [change.before] : [], `${change.kind}: version A contains only the original text`)
    assert.deepEqual(afterContent, change.after ? [change.after] : [], `${change.kind}: version B contains only the revised text`)
  }
}

async function expectPanelLayout(diff, { stacked = false } = {}) {
  const columns = diff.locator('.diff-columns')
  await expect(columns).toHaveCount(3)
  for (const column of await columns.all()) {
    const before = await column.getByTestId('journal-diff-before').boundingBox()
    const after = await column.getByTestId('journal-diff-after').boundingBox()
    assert.ok(before?.width > 0 && after?.width > 0, 'Both comparison panels have a visible width')
    if (stacked) {
      assert.ok(after.y >= before.y + before.height - 1, 'Version B appears below version A on narrow screens')
      assert.ok(Math.abs(before.x - after.x) <= 1, 'The stacked panels share the same left edge')
    } else {
      assert.ok(after.x >= before.x + before.width - 1, 'Version B appears to the right of version A')
      assert.ok(Math.abs(before.y - after.y) <= 1, 'The compared panels share the same row on desktop')
    }
  }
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
  await page.getByTestId('language-selector').selectOption('zh-CN')
  await page.getByTestId('journal-title').fill(title)
  await page.getByTestId('journal-markdown').fill(beforeMarkdown)
  await page.getByTestId('save-journal').click()
  await page.waitForURL(/#\/journal-editor\/local-[a-z0-9-]+$/)
  const entryId = new URL(page.url()).hash.split('/').at(-1)

  await page.getByTestId('journal-title').fill(title)
  await page.getByTestId('journal-markdown').fill(afterMarkdown)
  await page.getByTestId('save-journal').click()
  await expect(page.getByTestId('journal-save-status')).toContainText('已保存在此浏览器')

  const comparison = page.getByTestId('journal-version-comparison')
  const versionA = comparison.getByTestId('journal-version-a')
  const versionB = comparison.getByTestId('journal-version-b')
  await expect(versionA.locator('option')).toHaveCount(2)
  await expect(versionB.locator('option')).toHaveCount(2)
  await versionA.selectOption('1')
  await versionB.selectOption('2')
  const diff = comparison.getByTestId('journal-version-diff')
  await expect(diff).toBeVisible()
  await expectDiff(diff)
  await expectPanelLayout(diff)

  const snapshot = await page.evaluate(key => localStorage.getItem(key), storageKey)
  assert.ok(snapshot, 'The saved draft is persisted in the isolated browser context')
  const savedEntry = JSON.parse(snapshot).find(entry => entry.id === entryId)
  assert.ok(savedEntry, 'The compared versions belong to the saved draft')
  assert.equal(savedEntry.versions.length, 2, 'Both saves create versions on the same draft')
  assert.deepEqual(savedEntry.versions.map(version => version.markdown), [beforeMarkdown, afterMarkdown])

  const unsavedTitle = `${title}（未保存）`
  const unsavedMarkdown = `${afterMarkdown}\nSMOKE_UNSAVED_尚未保存`
  const markdownInput = page.getByTestId('journal-markdown')
  await page.getByTestId('journal-title').fill(unsavedTitle)
  await markdownInput.fill(unsavedMarkdown)
  await versionB.selectOption('1')
  await expect(comparison.getByTestId('journal-version-diff-message')).toHaveText('这两个已保存版本没有文字差异。')
  await versionB.selectOption('2')
  await expectDiff(diff)
  await expect(diff).not.toContainText('SMOKE_UNSAVED_尚未保存')

  const editorUrl = page.url()
  const statusBeforeReturn = await page.getByTestId('journal-save-status').innerText()
  const returnEditor = comparison.getByTestId('journal-return-editor')
  await expect(returnEditor).toHaveAttribute('type', 'button')
  await returnEditor.click()
  await expect(page).toHaveURL(editorUrl)
  await expect(markdownInput).toBeFocused()
  await expect(markdownInput).toHaveValue(unsavedMarkdown)
  await expect(page.getByTestId('journal-title')).toHaveValue(unsavedTitle)
  await expect(page.getByTestId('journal-save-status')).toHaveText(statusBeforeReturn)
  await markdownInput.press('ControlOrMeta+End')
  await page.keyboard.insertText('\nSMOKE_CONTINUED_继续编辑')
  await expect(markdownInput).toHaveValue(`${unsavedMarkdown}\nSMOKE_CONTINUED_继续编辑`)
  await expect(versionA).toHaveValue('1')
  await expect(versionB).toHaveValue('2')
  await expect(versionA.locator('option')).toHaveCount(2)
  await expect(versionB.locator('option')).toHaveCount(2)
  await expectDiff(diff)
  const storageAfterReturn = await page.evaluate(key => localStorage.getItem(key), storageKey)
  assert.equal(storageAfterReturn, snapshot, 'Comparing and returning to unsaved editing does not modify the saved draft or revision history')

  await page.setViewportSize({ width: 390, height: 844 })
  await diff.scrollIntoViewIfNeeded()
  await expectDiff(diff)
  await expectPanelLayout(diff, { stacked: true })
  const overflowingElements = await page.evaluate(() => {
    const elements = [document.documentElement, ...document.querySelectorAll('[data-testid="journal-version-comparison"], .diff-columns, [data-testid="journal-diff-before"], [data-testid="journal-diff-after"]')]
    return elements.filter(element => element.scrollWidth > element.clientWidth + 1)
      .map(element => element.dataset.testid || element.className || element.tagName)
  })
  assert.deepEqual(overflowingElements, [], 'The narrow-screen page and comparison panels have no horizontal overflow')

  assert.deepEqual(browserErrors, [], 'The draft version workflow has no browser console or page errors')
  assert.deepEqual(serverErrors, [], 'The draft version workflow has no HTTP 5xx responses')
  console.log('稿件版本比较冒烟通过：已验证两个已保存版本的真实并排差异、保留未保存编辑和历史的返回操作，以及窄屏无溢出。')
} finally {
  await context?.close()
  await browser?.close()
  await stopServer(serverProcess)
}
