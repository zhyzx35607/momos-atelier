import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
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
  console.log('用法：node scripts/smoke_momos_commission_progress_filter.mjs\n启动临时共享 API、应用和真实 Chromium，通过界面创建合成委托并发布交付，验证四类制作阶段、刷新恢复和独立客户进度页。业务流程不使用 Mock 或数据注入；仅在临时 API 文件中追加合成私密字段，验证客户响应严格脱敏。')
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
  if (index === 1) {
    await page.goto(new URL('#/commission', appUrl).href, { waitUntil: 'domcontentloaded' })
  } else {
    await page.getByRole('link', { name: /查看客户表单/ }).click()
  }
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
  await page.getByRole('link', { name: /画室工作台.*委托收件箱/ }).click()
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
  const progressLink = commission.getByRole('link', { name: /查看客户进度页/ })
  const progressUrl = new URL(await progressLink.getAttribute('href'), appUrl).href
  const briefId = (await progressLink.getAttribute('data-testid')).slice('commission-progress-'.length)
  assert.equal(new URL(progressUrl).search, '')
  assert.equal(new URL(progressUrl).hash, `#/commission-progress/${encodeURIComponent(briefId)}`)
  return { briefId, progressUrl }
}

async function assertPhase(page, phase, records) {
  await check(page.getByTestId(`inbox-filter-${phase}`)).toHaveAttribute('aria-selected', 'true')
  await check.poll(() => new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('phase')).toBe(phase)
  const cards = page.getByTestId('commission-inbox-item')
  await check(cards).toHaveCount(records.length)
  await check(page.getByTestId('commission-inbox-result-count')).toHaveAttribute('data-count', String(records.length))
  for (const sample of samples) {
    await check(cards.filter({ hasText: sample.brief.clientName })).toHaveCount(records.includes(sample) ? 1 : 0)
  }
  if (!records.length) await check(page.getByTestId('commission-inbox-empty')).toBeVisible()
}

async function selectPhase(page, phase, records) {
  await page.getByTestId(`inbox-filter-${phase}`).click()
  await assertPhase(page, phase, records)
}

async function assertCounts(page, counts) {
  for (const [phase, count] of Object.entries(counts)) {
    await check(page.getByTestId(`inbox-filter-${phase}`).locator('.tab-count')).toHaveText(String(count))
  }
}

async function verifyPublicPortals(projects) {
  const records = JSON.parse(await readFile(dataFile, 'utf8'))
  assert.equal(Object.keys(records.clientPortals).length, samples.length)
  const privateValues = samples.map((record, index) => `progress-filter-${index + 1}@example.test`)
  for (const [index, project] of projects.entries()) {
    const portal = records.clientPortals[project.briefId]
    assert.ok(portal?.editorKey, '创作者共享记录应包含仅供编辑的密钥')
    const email = `private-progress-${index}@example.test`
    const internalNote = `creator-only-progress-note-${index}`
    const unknownField = `private-progress-extra-${index}`
    privateValues.push(portal.editorKey, email, internalNote, unknownField)
    Object.assign(portal, { email, internalNote, unknownField })
    Object.assign(portal.brief, { email, internalNote, unknownField })
    for (const stage of portal.projectStages) Object.assign(stage, { internalNote, unknownField })
  }
  await writeFile(dataFile, `${JSON.stringify(records)}\n`)

  for (const [index, project] of projects.entries()) {
    const response = await fetch(`${apiUrl}/api/client-portals/${encodeURIComponent(project.briefId)}`)
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.deepEqual(Object.keys(body), ['portal'])
    const { portal } = body
    assert.deepEqual(Object.keys(portal).sort(), ['briefId', 'brief', 'projectStages', 'currentStage', 'progressDescription', 'nextStep', 'updatedAt'].sort())
    assert.deepEqual(Object.keys(portal.brief).sort(), ['id', 'clientName', 'idea', 'artworkType', 'size', 'usage', 'deadline'].sort())
    assert.equal(portal.briefId, project.briefId)
    assert.equal(portal.brief.id, project.briefId)
    const sample = samples[index]
    assert.equal(portal.brief.clientName, sample.brief.clientName)
    for (const field of ['currentStage', 'progressDescription', 'nextStep']) assert.equal(portal[field], sample[field])
    assert.deepEqual(portal.projectStages.map(({ name, date, description, status }) => ({ name, date, description, status })), sample.projectStages)
    for (const stage of portal.projectStages) {
      assert.deepEqual(Object.keys(stage).sort(), ['id', 'name', 'date', 'description', 'status'].sort())
    }
    for (const value of privateValues) assert.equal(JSON.stringify(body).includes(value), false, '客户 API 不得泄露私密值')
  }
  return privateValues
}

async function expectCustomerProgress(browser, progressUrl, record, privateValues) {
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    monitor(page, browserErrors)
    await page.goto(progressUrl, { waitUntil: 'domcontentloaded' })
    for (const refreshed of [false, true]) {
      if (refreshed) await page.reload({ waitUntil: 'domcontentloaded' })
      await check(page.getByTestId('commission-progress-page')).toBeVisible()
      const update = page.getByTestId('commission-progress-latest-update')
      await check(update.locator('h2')).toHaveText(record.currentStage)
      await check(update).toContainText(record.progressDescription)
      await check(page.getByTestId('commission-progress-next-step')).toContainText(record.nextStep)
      const stages = page.getByTestId('commission-progress-phase')
      await check(stages).toHaveCount(record.projectStages.length)
      await check(stages.locator('h3')).toHaveText(record.projectStages.map(stage => stage.name))
      for (const [index, stage] of record.projectStages.entries()) {
        await check(stages.nth(index)).toContainText(stage.description)
        await check(stages.nth(index).locator('time')).toHaveAttribute('datetime', stage.date)
        await check(stages.nth(index).locator('.phase-status')).toHaveText(stage.status === 'complete' ? '已完成' : '待进行')
      }
      for (const other of samples.filter(sample => sample !== record)) {
        await check(update).not.toContainText(other.progressDescription)
      }
      const html = await page.content()
      for (const value of [...privateValues, 'editorKey', 'internalNote', 'unknownField']) {
        assert.equal(html.includes(value), false, '客户页面不得泄露内部字段或私密值')
      }
      assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('momo-commission-briefs-v1') || '[]')), [])
      assert.equal(await page.evaluate(() => localStorage.getItem('momo-client-portal-editor-keys-v1')), null)
    }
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

  const projects = []
  for (const [index, record] of samples.entries()) {
    await createCommission(page, record, index + 1)
    projects.push(await saveProgress(page, record))
  }

  await check(page.getByRole('tablist', { name: '按制作阶段筛选', exact: true }).getByRole('tab')).toHaveCount(4)
  await assertCounts(page, { 'pending-confirmation': 3, 'in-progress': 0, 'awaiting-acceptance': 0, completed: 0 })
  await selectPhase(page, 'in-progress', [])
  await selectPhase(page, 'pending-confirmation', samples)
  await page.getByTestId(`inbox-status-${projects[0].briefId}`).selectOption('discussing')
  await assertPhase(page, 'pending-confirmation', samples)
  for (const project of projects.slice(0, 2)) {
    await page.getByTestId(`inbox-status-${project.briefId}`).selectOption('accepted')
  }
  await assertCounts(page, { 'pending-confirmation': 1, 'in-progress': 2, 'awaiting-acceptance': 0, completed: 0 })
  await selectPhase(page, 'in-progress', samples.slice(0, 2))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await assertPhase(page, 'in-progress', samples.slice(0, 2))
  await page.getByTestId('delivery-filter-completed').click()
  await assertPhase(page, 'in-progress', [])
  await page.getByTestId('delivery-filter-all').click()
  await assertPhase(page, 'in-progress', samples.slice(0, 2))

  await page.getByTestId(`delivery-editor-${projects[0].briefId}`).click()
  await page.getByTestId('delivery-upload-input').setInputFiles(join(root, 'public/artwork-delivery-example.svg'))
  await page.getByTestId('delivery-file-select').check()
  await page.getByTestId('delivery-file-final').check()
  await page.getByTestId('delivery-note').fill('合成委托交付，仅用于阶段筛选验收。')
  await page.getByTestId('delivery-publish').click()
  await check(page.getByRole('status')).toContainText(/已发布|已保存在此浏览器/)
  await page.getByRole('link', { name: '返回工作台 →', exact: true }).click()
  await assertCounts(page, { 'pending-confirmation': 1, 'in-progress': 1, 'awaiting-acceptance': 1, completed: 0 })
  await selectPhase(page, 'pending-confirmation', [samples[2]])
  await selectPhase(page, 'in-progress', [samples[1]])
  await selectPhase(page, 'awaiting-acceptance', [samples[0]])
  await page.reload({ waitUntil: 'domcontentloaded' })
  await assertPhase(page, 'awaiting-acceptance', [samples[0]])
  await page.getByTestId('commission-delivery-mark-complete').click()
  await assertPhase(page, 'awaiting-acceptance', [])
  await assertCounts(page, { 'pending-confirmation': 1, 'in-progress': 1, 'awaiting-acceptance': 0, completed: 1 })
  await selectPhase(page, 'completed', [samples[0]])
  await page.reload({ waitUntil: 'domcontentloaded' })
  await assertPhase(page, 'completed', [samples[0]])

  const privateValues = await verifyPublicPortals(projects)
  for (const [index, project] of projects.entries()) {
    await expectCustomerProgress(browser, project.progressUrl, samples[index], privateValues)
  }

  assert.deepEqual(browserErrors, [], `浏览器无 console.error、未捕获页面异常或 HTTP 5xx：${browserErrors.join('; ')}`)
  console.log(`委托阶段筛选冒烟通过：${JSON.stringify({
    result: '通过',
    sharedApi: '真实临时 API',
    mocksUsed: false,
    sampleCommissionCount: samples.length,
    phaseCounts: { 'pending-confirmation': 1, 'in-progress': 1, 'awaiting-acceptance': 0, completed: 1 },
    awaitingAcceptanceVerified: true,
    filterRefreshPersistence: true,
    emptyResultsVerified: true,
    customerProgressPages: samples.length,
    customerRefreshPersistence: true,
    publicApiAllowlist: true,
    privateFieldProbesPassed: true,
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
