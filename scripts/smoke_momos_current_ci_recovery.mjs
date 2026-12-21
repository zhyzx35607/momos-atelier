import assert from 'node:assert/strict'
import { access, mkdir, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect as playwrightExpect } from '@playwright/test'

const expect = playwrightExpect.configure({ timeout: 30_000 })
const root = fileURLToPath(new URL('../', import.meta.url))
const appPath = '/momos-atelier/'
const draftStorageKey = 'momo-commission-brief-draft-v1'
const commissionsStorageKey = 'momo-commission-briefs-v1'
const workId = 'sakura-dream'
const entry = {
  artworkType: 'scene',
  size: 'large',
  usage: 'commercial',
  deadline: 'rush',
  idea: 'SMOKE-CI 恢复验证：画一位旅人在樱花雨中阅读。请保留暖金色灯光和书页上的中文题字。',
  referenceText: 'https://example.invalid/momos-current-ci-recovery/mood\nhttps://example.invalid/momos-current-ci-recovery/palette',
}

function parseArguments(args) {
  let evidenceDirectory = process.env.MOMOS_CURRENT_CI_RECOVERY_EVIDENCE_DIR
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]
    if (argument === '--evidence-dir') {
      const value = args[index + 1]
      if (!value || value.startsWith('--')) throw new Error('--evidence-dir 后必须提供证据目录路径')
      evidenceDirectory = value
      index += 1
    } else if (argument.startsWith('--evidence-dir=')) {
      evidenceDirectory = argument.slice('--evidence-dir='.length)
      if (!evidenceDirectory) throw new Error('--evidence-dir 后必须提供证据目录路径')
    } else {
      throw new Error(`未知参数：${argument}`)
    }
  }
  return resolve(root, evidenceDirectory || 'docs/verification/momos-current-ci-recovery')
}

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke_momos_current_ci_recovery.mjs [--evidence-dir <目录>]\n使用已安装的 Chromium 启动真实 Vite 应用，并验证浏览作品、保存委托草稿、刷新恢复和清除草稿。不模拟接口，也不安装浏览器。可通过 CHROMIUM_PATH 指定现有浏览器；通过 MOMOS_CURRENT_CI_RECOVERY_EVIDENCE_DIR 或 --evidence-dir 指定证据目录（默认：docs/verification/momos-current-ci-recovery）。脚本会保存截图、vite-output.txt 和 result.json。')
  process.exit(0)
}

const evidenceDirectory = parseArguments(process.argv.slice(2))
const artifactPaths = {
  viteOutput: join(evidenceDirectory, 'vite-output.txt'),
  result: join(evidenceDirectory, 'result.json'),
}
const startedAt = new Date().toISOString()
const screenshots = []
const completedChecks = []
const consoleErrors = []
const pageErrors = []
const serverErrors = []
const cleanupErrors = []
let app
let browser
let context
let page
let appUrl
let browserPath
let selectedWork
let savedDraft
let restoredEntry
let commissionRecordsBefore
let commissionRecordsAfter
let failure

async function unusedPort() {
  const probe = createServer()
  await new Promise((resolvePromise, reject) => {
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', resolvePromise)
  })
  const { port } = probe.address()
  await new Promise((resolvePromise, reject) => probe.close(error => error ? reject(error) : resolvePromise()))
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

async function waitForApp(url, runningApp) {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (runningApp.getStartupError()) throw runningApp.getStartupError()
    if (runningApp.server.exitCode !== null || runningApp.server.signalCode !== null) {
      throw new Error(`Vite exited before starting.\n${runningApp.getOutput()}`)
    }
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(2_000) })).ok) return
    } catch {}
    await delay(200)
  }
  throw new Error(`Vite did not become reachable at ${url}.\n${runningApp.getOutput()}`)
}

async function stopServer(server) {
  if (!server || server.exitCode !== null || server.signalCode !== null || !server.pid) return
  const exited = new Promise(resolvePromise => server.once('exit', resolvePromise))
  server.kill('SIGTERM')
  const stopped = await Promise.race([exited.then(() => true), delay(2_000).then(() => false)])
  if (!stopped) {
    server.kill('SIGKILL')
    await exited
  }
}

async function launchBrowser(executablePath) {
  const originalWorkingDirectory = process.cwd()
  const originalTempDirectory = process.env.TMPDIR
  process.chdir(root)
  process.env.TMPDIR = '.'
  try {
    return await chromium.launch({ executablePath, args: ['--no-sandbox'] })
  } finally {
    process.chdir(originalWorkingDirectory)
    if (originalTempDirectory === undefined) delete process.env.TMPDIR
    else process.env.TMPDIR = originalTempDirectory
  }
}

async function screenshot(name) {
  const path = join(evidenceDirectory, name)
  await page.screenshot({ path, fullPage: true })
  screenshots.push(name)
}

async function storageValue(key) {
  return page.evaluate(storageKey => localStorage.getItem(storageKey), key)
}

async function fillEntry() {
  await page.locator(`input[name="artworkType"][value="${entry.artworkType}"]`).check()
  await page.getByTestId('commission-size').selectOption(entry.size)
  await page.getByTestId('commission-usage').selectOption(entry.usage)
  await page.getByTestId('commission-deadline').selectOption(entry.deadline)
  await page.getByTestId('commission-idea').fill(entry.idea)
  await page.getByTestId('commission-references').fill(entry.referenceText)
}

async function expectEntry() {
  await expect(page.locator(`input[name="artworkType"][value="${entry.artworkType}"]`)).toBeChecked()
  await expect(page.getByTestId('commission-size')).toHaveValue(entry.size)
  await expect(page.getByTestId('commission-usage')).toHaveValue(entry.usage)
  await expect(page.getByTestId('commission-deadline')).toHaveValue(entry.deadline)
  await expect(page.getByTestId('commission-idea')).toHaveValue(entry.idea)
  await expect(page.getByTestId('commission-references')).toHaveValue(entry.referenceText)
}

async function readFormEntry() {
  return {
    artworkType: await page.locator('input[name="artworkType"]:checked').inputValue(),
    size: await page.getByTestId('commission-size').inputValue(),
    usage: await page.getByTestId('commission-usage').inputValue(),
    deadline: await page.getByTestId('commission-deadline').inputValue(),
    idea: await page.getByTestId('commission-idea').inputValue(),
    referenceText: await page.getByTestId('commission-references').inputValue(),
  }
}

function validateSavedDraft(rawDraft) {
  assert.ok(rawDraft, '页面上的保存操作应写入本地委托草稿')
  const draft = JSON.parse(rawDraft)
  assert.equal(draft.version, 1, '已保存草稿应使用当前版本')
  for (const [field, value] of Object.entries(entry)) {
    assert.equal(draft[field], value, `已保存草稿应保留字段：${field}`)
  }
  assert.equal(draft.workReferenceId, workId, '草稿应保留所选作品引用')
  assert.ok(!Object.hasOwn(draft, 'clientName'), '草稿不应包含客户姓名')
  assert.ok(!Object.hasOwn(draft, 'email'), '草稿不应包含电子邮箱')
  return draft
}

function assertNoCommissionSubmission(rawRecords) {
  if (rawRecords === null) return
  const records = JSON.parse(rawRecords)
  assert.deepEqual(records, [], '草稿操作不应创建正式委托记录')
}

await mkdir(evidenceDirectory, { recursive: true })

try {
  const port = await unusedPort()
  appUrl = `http://127.0.0.1:${port}${appPath}`
  app = startApp(port)
  await waitForApp(appUrl, app)

  browserPath = process.env.CHROMIUM_PATH || chromium.executablePath()
  await access(browserPath)
  browser = await launchBrowser(browserPath)
  context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, locale: 'zh-CN' })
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
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(appUrl, { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('navigation', { name: '主导航' })).toBeVisible()

  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '作品集', exact: true }).click()
  await page.waitForURL(/#\/works(?:\?|$)/)
  await expect(page.getByRole('heading', { name: '作品集' })).toBeVisible()
  const artworkCard = page.locator(`button[data-testid="work-card-${workId}"]`)
  await expect(artworkCard).toBeVisible()
  await artworkCard.click()
  await page.waitForURL(url => {
    if (url.hash.split('?')[0] !== '#/works') return false
    return new URLSearchParams(url.hash.split('?')[1] || '').get('work') === workId
  })
  const lightbox = page.getByTestId('work-lightbox')
  await expect(lightbox).toBeVisible()
  await expect(lightbox.locator('.lightbox-header h2')).toHaveText('樱花梦境')
  const artworkDetailUrl = page.url()
  selectedWork = {
    id: workId,
    title: (await lightbox.locator('.lightbox-header h2').textContent()).trim(),
    url: artworkDetailUrl,
  }
  await screenshot('01-gallery-artwork-detail.png')
  completedChecks.push('在运行中的 Vite 应用内打开作品集和作品详情')

  await lightbox.getByTestId('work-reference-commission').click()
  await page.waitForURL(url => {
    if (!url.hash.startsWith('#/commission?')) return false
    return new URLSearchParams(url.hash.split('?')[1] || '').get('work') === workId
  })
  await expect(page.getByTestId('commission-idea')).toBeVisible()
  const workReference = page.getByTestId('commission-work-reference')
  await expect(workReference).toBeVisible()
  await expect(workReference).toContainText(selectedWork.title)
  assert.equal(new URL(await workReference.getByRole('link').getAttribute('href'), page.url()).href, selectedWork.url, '委托表单应链接回实际打开的作品详情')
  await fillEntry()
  await expectEntry()
  commissionRecordsBefore = await storageValue(commissionsStorageKey)
  assertNoCommissionSubmission(commissionRecordsBefore)
  completedChecks.push('将所选作品带入委托表单并填写全部需求字段')

  await page.getByTestId('commission-save-draft').click()
  await expect(page.getByTestId('commission-draft-status')).toContainText('草稿已保存在此设备')
  const savedDraftRaw = await storageValue(draftStorageKey)
  savedDraft = validateSavedDraft(savedDraftRaw)
  commissionRecordsAfter = await storageValue(commissionsStorageKey)
  assert.equal(commissionRecordsAfter, commissionRecordsBefore, '保存草稿不应改动正式委托记录')
  await expect(page.getByTestId('commission-submit-status')).toHaveCount(0)
  await screenshot('02-local-draft-saved.png')
  completedChecks.push('在不提交委托的情况下保存本地草稿')

  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId('commission-resume-draft')).toBeVisible()
  await expect(page.getByTestId('commission-resume-draft')).toBeEnabled()
  await page.getByTestId('commission-resume-draft').click()
  await expectEntry()
  await expect(page.getByTestId('commission-work-reference')).toContainText(selectedWork.title)
  await expect(page.getByTestId('commission-draft-status')).toContainText('已恢复草稿')
  restoredEntry = await readFormEntry()
  assert.deepEqual(restoredEntry, entry, '刷新后明确恢复应还原每个已保存的委托字段')
  assert.equal(await storageValue(draftStorageKey), savedDraftRaw, '恢复草稿不应删除或改写草稿')
  commissionRecordsAfter = await storageValue(commissionsStorageKey)
  assert.equal(commissionRecordsAfter, commissionRecordsBefore, '恢复草稿不应提交委托')
  await expect(page.getByTestId('commission-submit-status')).toHaveCount(0)
  await screenshot('03-draft-restored-after-reload.png')
  completedChecks.push('刷新页面后明确恢复全部字段和作品引用')

  await page.getByTestId('commission-clear-draft').click()
  await expect(page.getByTestId('commission-draft-status')).toContainText('已清除此设备上的草稿')
  assert.equal(await storageValue(draftStorageKey), null, '清除操作应删除本地临时草稿')
  await expect(page.getByTestId('commission-clear-draft')).toHaveCount(0)
  await expect(page.getByTestId('commission-resume-draft')).toBeDisabled()
  commissionRecordsAfter = await storageValue(commissionsStorageKey)
  assert.equal(commissionRecordsAfter, commissionRecordsBefore, '清除草稿不应提交委托')
  await expect(page.getByTestId('commission-submit-status')).toHaveCount(0)
  await screenshot('04-local-draft-cleared.png')
  completedChecks.push('使用页面控件清除临时草稿，且未提交委托')

  await page.reload({ waitUntil: 'domcontentloaded' })
  assert.equal(await storageValue(draftStorageKey), null, '再次刷新后已清除的草稿仍应不存在')
  commissionRecordsAfter = await storageValue(commissionsStorageKey)
  assert.equal(commissionRecordsAfter, commissionRecordsBefore, '完整恢复流程不应创建委托提交记录')
  await expect(page.getByTestId('commission-submit-status')).toHaveCount(0)
  completedChecks.push('再次刷新后已清除的草稿仍不存在，且未提交委托')

  await delay(200)
  assert.deepEqual(consoleErrors, [], '流程不应产生浏览器控制台错误')
  assert.deepEqual(pageErrors, [], '流程不应产生未捕获的页面错误')
  assert.deepEqual(serverErrors, [], '流程不应产生 HTTP 5xx 响应')
} catch (error) {
  failure = error
  if (page && !page.isClosed()) {
    try {
      await screenshot('failure.png')
    } catch (screenshotError) {
      cleanupErrors.push(`保存失败截图时出错：${screenshotError.message}`)
    }
  }
} finally {
  for (const [label, close] of [
    ['浏览器上下文', () => context?.close()],
    ['浏览器', () => browser?.close()],
    ['Vite 服务', () => stopServer(app?.server)],
  ]) {
    try {
      await close()
    } catch (error) {
    cleanupErrors.push(`${label}清理失败：${error.message}`)
    }
  }
  if (!failure && (pageErrors.length || serverErrors.length || cleanupErrors.length)) {
    failure = new Error('流程或清理期间出现浏览器、服务端或清理错误，请查看 result.json')
  }
  await writeFile(artifactPaths.viteOutput, app?.getOutput() || '', 'utf8')
  await writeFile(artifactPaths.result, `${JSON.stringify({
    status: failure ? 'failed' : 'passed',
    startedAt,
    finishedAt: new Date().toISOString(),
    evidenceDirectory,
    appUrl,
    browserPath,
    constraints: { realViteApp: true, browserInstallAttempted: false, apiMocksUsed: false },
    artwork: selectedWork || null,
    formEntry: entry,
    savedDraft: savedDraft || null,
    restoredEntry: restoredEntry || null,
    commissionRecordsBefore,
    commissionRecordsAfter,
    completedChecks,
    screenshots,
    artifacts: { viteOutput: artifactPaths.viteOutput, result: artifactPaths.result },
    errors: { console: consoleErrors, page: pageErrors, http5xx: serverErrors, cleanup: cleanupErrors },
    failure: failure ? { message: failure.message, stack: failure.stack } : null,
    cleanup: { serverStopped: !app || app.server.exitCode !== null || app.server.signalCode !== null },
  }, null, 2)}\n`, 'utf8')
}

if (failure) {
  console.error(`Momos 当前 CI 恢复冒烟检查失败。证据目录：${evidenceDirectory}`)
  throw failure
}

console.log('Momos 当前 CI 恢复冒烟检查通过：已通过真实浏览器验证作品浏览、作品带入委托、本地草稿保存、刷新恢复和清除，全程未提交委托。')
console.log(`证据目录：${evidenceDirectory}`)
