import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const appPath = '/momos-atelier/'
const check = expect.configure({ timeout: 30_000 })

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke_momos_commission_progress_filter.mjs\n启动临时共享 API、应用和真实 Chromium，使用合成委托验证按当前制作阶段筛选，并确认客户页面显示已保存进度。不会导入样例文件、模拟 API 或改写应用数据。')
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

async function waitFor(url, child, label) {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`${label} 启动前退出（代码 ${child.exitCode ?? child.signalCode}）`)
    }
    try {
      if ((await fetch(url)).ok) return
    } catch {}
    await delay(200)
  }
  throw new Error(`${label} 未能在 ${url} 启动`)
}

async function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  const exited = new Promise(resolve => child.once('exit', resolve))
  child.kill('SIGTERM')
  await Promise.race([exited, delay(2_000)])
  if (child.exitCode === null && child.signalCode === null) {
    child.kill('SIGKILL')
    await exited
  }
}

function monitor(page, errors) {
  page.on('console', message => {
    if (message.type() === 'error') errors.push(`console.error: ${message.text()}`)
  })
  page.on('pageerror', error => errors.push(`pageerror: ${error.message}`))
  page.on('response', response => {
    if (response.status() >= 500) errors.push(`HTTP ${response.status()}: ${response.url()}`)
  })
}

async function createCommission(page, record, index) {
  await page.goto(new URL('#/commission', appUrl).href, { waitUntil: 'domcontentloaded' })
  await page.locator(`input[name="artworkType"][value="${record.brief.artworkType}"]`).check()
  await page.getByTestId('commission-size').selectOption(record.brief.size)
  await page.getByTestId('commission-usage').selectOption(record.brief.usage)
  await page.getByTestId('commission-deadline').selectOption('standard')
  await page.getByTestId('commission-name').fill(record.brief.clientName)
  await page.getByTestId('commission-email').fill(`progress-filter-${index}@example.test`)
  await page.getByTestId('commission-idea').fill(record.brief.idea)
  const invalidFields = await page.locator('form').evaluate(form => [...form.querySelectorAll(':invalid')].map(field => ({
    field: field.name || field.getAttribute('data-testid') || field.tagName.toLowerCase(),
    message: field.validationMessage,
  })))
  assert.deepEqual(invalidFields, [], `第 ${index} 份委托应通过浏览器表单校验：${JSON.stringify(invalidFields)}`)
  await page.getByTestId('submit-commission').click()
  const submitStatus = page.getByTestId('commission-submit-status')
  try {
    await check(submitStatus).toContainText('已保存到画室收件箱')
  } catch (error) {
    const diagnostics = await page.evaluate(() => ({
      pageTitle: document.querySelector('h1')?.textContent?.trim() || '',
      submitButton: document.querySelector('[data-testid="submit-commission"]')?.textContent?.trim() || '',
      alerts: [...document.querySelectorAll('[role="alert"]')].map(alert => alert.textContent.trim()),
      savedBriefCount: (() => {
        try {
          return JSON.parse(localStorage.getItem('momo-commission-briefs-v1') || '[]').length
        } catch {
          return null
        }
      })(),
    }))
    throw new Error(`第 ${index} 份委托提交状态未出现；页面诊断：${JSON.stringify(diagnostics)}；${error.message}`)
  }
}

async function saveProgress(page, record) {
  await page.goto(new URL('#/commission-inbox', appUrl).href, { waitUntil: 'domcontentloaded' })
  const commission = page.getByTestId('commission-inbox-item').filter({ hasText: record.brief.clientName })
  await check(commission).toBeVisible()
  const editor = commission.getByTestId('commission-stages')
  await editor.getByTestId('current-stage-input').fill(record.currentStage)
  await editor.getByTestId('progress-description-input').fill(record.progressDescription)
  await editor.getByTestId('next-step-input').fill(record.nextStep)
  for (const [index, stage] of record.projectStages.entries()) {
    await editor.getByTestId('stage-add').click()
    await editor.getByTestId(`stage-name-${index}`).fill(stage.name)
    await editor.getByTestId(`stage-date-${index}`).fill(stage.date)
    await editor.getByTestId(`stage-note-${index}`).fill(stage.description)
    await editor.getByTestId(`stage-status-${index}`).selectOption(stage.status)
  }
  await editor.getByTestId('stage-save').click()
  await check(editor.getByTestId('stage-save-state')).toContainText('阶段已同步到共享委托')
  return commission.getByTestId('share-link').inputValue()
}

async function expectCustomerProgress(browser, shareUrl, record) {
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    await page.goto(shareUrl, { waitUntil: 'domcontentloaded' })
    await check(page.getByTestId('client-portal')).toBeVisible()
    await check(page.locator('#brief-title')).toHaveText(record.brief.clientName)
    await check(page.getByTestId('current-stage-value')).toHaveText(record.currentStage)
    await check(page.getByTestId('progress-description-value')).toHaveText(record.progressDescription)
    await check(page.getByTestId('next-step-value')).toHaveText(record.nextStep)
    const stageRows = page.getByTestId('project-stage-row')
    await check(stageRows).toHaveCount(record.projectStages.length)
    await check(stageRows.locator('h3')).toHaveText(record.projectStages.map(stage => stage.name))
    await check(page.locator('body')).not.toContainText(`progress-filter-`)
  } finally {
    await context.close()
  }
}

const samplePath = join(root, 'examples/commission_progress_filter/commission-progress-samples.json')
const samples = JSON.parse(await readFile(samplePath, 'utf8')).records
assert.equal(samples.length, 3, '阶段筛选样例应包含三份合成委托')
assert.equal(samples.filter(record => record.currentStage === '线稿绘制').length, 2)
assert.equal(samples.filter(record => record.currentStage === '客户审核').length, 1)

const runtimeDirectory = await mkdtemp(join(tmpdir(), 'momos-commission-progress-filter-'))
const dataFile = join(runtimeDirectory, 'records.json')
const apiPort = await unusedPort()
const appPort = await unusedPort()
const apiUrl = `http://127.0.0.1:${apiPort}`
const appUrl = `http://127.0.0.1:${appPort}${appPath}`
const apiProcess = spawn(process.execPath, [join(root, 'scripts/commission-approvals-api.mjs')], {
  cwd: root,
  env: {
    ...process.env,
    APPROVALS_API_HOST: '127.0.0.1',
    APPROVALS_API_PORT: String(apiPort),
    APPROVALS_DATA_FILE: dataFile,
    APPROVALS_CORS_ORIGIN: `http://127.0.0.1:${appPort}`,
  },
  stdio: 'inherit',
})
const appProcess = spawn(process.execPath, [
  join(root, 'node_modules/vite/bin/vite.js'),
  '--host', '127.0.0.1',
  '--port', String(appPort),
  '--strictPort',
  '--bypass-lock',
], {
  cwd: root,
  env: { ...process.env, VITE_COMMISSION_APPROVALS_API_URL: apiUrl },
  stdio: 'inherit',
})
let browser
const browserErrors = []

try {
  await waitFor(`${apiUrl}/health`, apiProcess, '临时委托共享 API')
  await waitFor(appUrl, appProcess, 'Vite 应用')
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  })
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } })
  const page = await context.newPage()
  monitor(page, browserErrors)
  await page.emulateMedia({ reducedMotion: 'reduce' })

  const shareUrls = []
  for (const [index, record] of samples.entries()) {
    await createCommission(page, record, index + 1)
    shareUrls.push(await saveProgress(page, record))
  }

  await expectCustomerProgress(browser, shareUrls[0], samples[0])

  await page.goto(new URL('#/commission-inbox', appUrl).href, { waitUntil: 'domcontentloaded' })
  const stageFilter = page.getByLabel('按当前制作阶段筛选')
  assert.equal(await stageFilter.count(), 1, '委托工作台必须提供可访问的“按当前制作阶段筛选”控件')
  await check(stageFilter).toBeVisible()
  await stageFilter.selectOption({ label: '线稿绘制' })
  const commissionCards = page.getByTestId('commission-inbox-item')
  await check(commissionCards).toHaveCount(2)
  for (const record of samples.filter(item => item.currentStage === '线稿绘制')) {
    await check(commissionCards.filter({ hasText: record.brief.clientName })).toHaveCount(1)
  }
  await check(commissionCards.filter({ hasText: samples[1].brief.clientName })).toHaveCount(0)

  await stageFilter.selectOption({ label: '客户审核' })
  await check(commissionCards).toHaveCount(1)
  await check(commissionCards.filter({ hasText: samples[1].brief.clientName })).toHaveCount(1)
  await check(commissionCards.filter({ hasText: samples[0].brief.clientName })).toHaveCount(0)

  const allOption = (await stageFilter.locator('option').allTextContents()).find(label => /全部/.test(label))
  assert.ok(allOption, '阶段筛选必须提供恢复全部委托的选项')
  await stageFilter.selectOption({ label: allOption })
  await check(commissionCards).toHaveCount(3)

  assert.deepEqual(browserErrors, [], `浏览器无 console.error、未捕获页面异常或 HTTP 5xx：${browserErrors.join('; ')}`)
  console.log(`委托阶段筛选冒烟通过：${JSON.stringify({
    result: '通过',
    sharedApi: '真实临时 API',
    mocksUsed: false,
    sampleCommissionCount: samples.length,
    stageCounts: { 线稿绘制: 2, 客户审核: 1 },
    customerProgressPage: '已验证',
  })}`)
  await context.close()
} catch (error) {
  process.stderr.write(`委托阶段筛选冒烟检查失败：${error.message}\n`)
  process.exitCode = 1
} finally {
  if (browser) await browser.close()
  await stop(appProcess)
  await stop(apiProcess)
  await rm(runtimeDirectory, { recursive: true, force: true })
}
