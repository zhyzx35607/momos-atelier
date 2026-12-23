import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { access, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const check = expect.configure({ timeout: 30_000 })
const startedAt = new Date().toISOString()
const privateMarker = `momos-ci-private-${randomUUID()}`
const privateValues = new Set([privateMarker])
const browserErrors = { console: [], page: [], http5xx: [] }
const browserErrorCounts = { console: 0, page: 0, http5xx: 0 }
const cleanupErrors = []
const completedChecks = []
const screenshots = []
const contexts = []
const pages = []
const projects = []
let samples = []
let evidenceDirectory
let runtimeDirectory
let dataFile
let apiUrl
let appUrl
let api
let app
let browser
let browserPath
let failure

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke_momos_ci_recovery.mjs [--evidence-dir <目录>]\n使用真实临时 API、Vite 和已安装的 Chromium，通过界面验证三份合成委托、阶段筛选、刷新恢复和客户进度隐私。不模拟业务接口，不安装浏览器。证据目录也可由 MOMOS_CI_RECOVERY_EVIDENCE_DIR 指定，默认在 TMPDIR；CHROMIUM_PATH 可指定已有浏览器。')
  process.exit(0)
}

function parseArguments(args) {
  let directory = process.env.MOMOS_CI_RECOVERY_EVIDENCE_DIR
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]
    if (argument === '--evidence-dir') {
      directory = args[index + 1]
      if (!directory || directory.startsWith('--')) throw new Error('--evidence-dir 后必须提供目录')
      index += 1
    } else if (argument.startsWith('--evidence-dir=')) {
      directory = argument.slice('--evidence-dir='.length)
      if (!directory) throw new Error('--evidence-dir 后必须提供目录')
    } else {
      throw new Error(`未知参数：${argument}`)
    }
  }
  return directory ? resolve(directory) : null
}

function redact(value) {
  let text = String(value).replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '')
  for (const secret of privateValues) text = text.split(secret).join('[已脱敏]')
  return text
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[邮箱已脱敏]')
    .replace(/\b[a-f0-9]{24,}\b/gi, '[密钥已脱敏]')
    .replace(/\b[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\b/gi, '[令牌已脱敏]')
    .replace(/((?:editor[-_ ]?key|access[-_ ]?token|token|authorization)["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1[凭据已脱敏]')
}

function json(value) {
  return `${JSON.stringify(value, (key, entry) => typeof entry === 'string' ? redact(entry) : entry, 2)}\n`
}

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

function startService(args, env) {
  const child = spawn(process.execPath, args, { cwd: root, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  let startupError
  const capture = stream => chunk => {
    output += `[${stream}] ${chunk}`
    if (output.length > 64_000) {
      const boundary = output.indexOf('\n', output.length - 64_000)
      output = boundary < 0 ? '' : output.slice(boundary + 1)
    }
  }
  child.stdout.setEncoding('utf8').on('data', capture('stdout'))
  child.stderr.setEncoding('utf8').on('data', capture('stderr'))
  child.once('error', error => { startupError = error })
  return { child, getOutput: () => redact(output), getStartupError: () => startupError }
}

async function waitFor(url, service, label) {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    if (service.getStartupError()) throw service.getStartupError()
    if (service.child.exitCode !== null || service.child.signalCode !== null) throw new Error(`${label} 启动前退出`)
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(2_000) })).ok) return
    } catch {}
    await delay(200)
  }
  throw new Error(`${label} 未能及时启动：${url}`)
}

async function stopService(service) {
  const child = service?.child
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return
  const exited = new Promise(resolvePromise => child.once('exit', resolvePromise))
  child.kill('SIGTERM')
  await Promise.race([exited, delay(2_000)])
  if (child.exitCode === null && child.signalCode === null) {
    child.kill('SIGKILL')
    await Promise.race([exited, delay(2_000)])
    assert.ok(child.exitCode !== null || child.signalCode !== null, '临时服务必须退出')
  }
}

function recordBrowserError(kind, value) {
  browserErrorCounts[kind] += 1
  if (browserErrors[kind].length < 100) browserErrors[kind].push(redact(value).slice(0, 4_000))
}

async function newContext() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, locale: 'zh-CN', reducedMotion: 'reduce' })
  contexts.push(context)
  context.on('page', page => {
    pages.push(page)
    page.on('console', message => {
      if (message.type() === 'error') recordBrowserError('console', `${message.text()} ${JSON.stringify(message.location())}`)
    })
    page.on('pageerror', error => recordBrowserError('page', error.stack || error.message))
    page.on('response', response => {
      if (response.status() >= 500) recordBrowserError('http5xx', `HTTP ${response.status()} ${response.url()}`)
    })
  })
  return context
}

async function screenshot(page, name) {
  const escapedSecrets = [...privateValues].map(value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const sensitiveText = new RegExp([...escapedSecrets, '[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}', '\\b[a-f0-9]{24,}\\b'].join('|'), 'i')
  await page.screenshot({ path: join(evidenceDirectory, name), fullPage: true, mask: [page.locator('input, textarea'), page.getByText(sensitiveText)] })
  screenshots.push(name)
}

async function createCommission(page, record, index) {
  await page.goto(new URL('#/commission', appUrl).href, { waitUntil: 'domcontentloaded' })
  await page.locator(`input[name="artworkType"][value="${record.brief.artworkType}"]`).check()
  await page.getByTestId('commission-size').selectOption(record.brief.size)
  await page.getByTestId('commission-usage').selectOption(record.brief.usage)
  await page.getByTestId('commission-deadline').selectOption('standard')
  await page.getByTestId('commission-name').fill(record.brief.clientName)
  const email = `${privateMarker}-${index}@example.test`
  privateValues.add(email)
  await page.getByTestId('commission-email').fill(email)
  await page.getByTestId('commission-idea').fill(record.brief.idea)
  await page.getByTestId('submit-commission').click()
  await check(page.getByTestId('commission-submit-status')).toContainText('已保存到画室收件箱')
  await page.getByRole('link', { name: /画室工作台.*委托收件箱/ }).click()
  const card = page.getByTestId('commission-inbox-item').filter({ hasText: record.brief.clientName })
  await check(card).toBeVisible()
  const editor = card.getByTestId('commission-stages')
  for (const [testId, value] of [['current-stage-input', record.currentStage], ['progress-description-input', record.progressDescription], ['next-step-input', record.nextStep]]) {
    await editor.getByTestId(testId).fill(value)
  }
  for (const [stageIndex, stage] of record.projectStages.entries()) {
    await editor.getByTestId('stage-add').click()
    await editor.getByTestId(`stage-name-${stageIndex}`).fill(stage.name)
    await editor.getByTestId(`stage-date-${stageIndex}`).fill(stage.date)
    await editor.getByTestId(`stage-note-${stageIndex}`).fill(stage.description)
    await editor.getByTestId(`stage-status-${stageIndex}`).selectOption(stage.status)
  }
  await editor.getByTestId('stage-save').click()
  await check(editor.getByTestId('stage-save-state')).toContainText('阶段已同步到共享委托')
  const link = card.getByRole('link', { name: /查看客户进度页/ })
  const briefId = (await link.getAttribute('data-testid')).slice('commission-progress-'.length)
  const progressUrl = new URL(await link.getAttribute('href'), appUrl).href
  assert.equal(new URL(progressUrl).search, '', '客户进度链接不得携带编辑凭据')
  assert.equal(new URL(progressUrl).hash, `#/commission-progress/${encodeURIComponent(briefId)}`)
  return { briefId, progressUrl }
}

async function assertPhase(page, phase, records) {
  await check(page.getByTestId(`inbox-filter-${phase}`)).toHaveAttribute('aria-selected', 'true')
  await check.poll(() => new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('phase')).toBe(phase)
  const cards = page.getByTestId('commission-inbox-item')
  await check(cards).toHaveCount(records.length)
  await check(page.getByTestId('commission-inbox-result-count')).toHaveAttribute('data-count', String(records.length))
  for (const record of samples) await check(cards.filter({ hasText: record.brief.clientName })).toHaveCount(records.includes(record) ? 1 : 0)
  if (!records.length) await check(page.getByTestId('commission-inbox-empty')).toBeVisible()
}

async function selectPhase(page, phase, records) {
  await page.getByTestId(`inbox-filter-${phase}`).click()
  await assertPhase(page, phase, records)
}

function assertPrivateAbsent(text, label, { allowedPublicEmails = [] } = {}) {
  for (const value of [...privateValues, 'editorKey', 'internalNote', 'unknownField']) {
    assert.equal(text.includes(value), false, `${label} 不得泄露私密值或内部字段`)
  }
  const allowedEmails = new Set(allowedPublicEmails.map(email => email.toLowerCase()))
  const unexpectedEmails = (text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [])
    .filter(email => !allowedEmails.has(email.toLowerCase()))
  assert.deepEqual(unexpectedEmails, [], `${label} 不得泄露邮箱`)
}

async function verifyPublicApi() {
  const records = JSON.parse(await readFile(dataFile, 'utf8'))
  const collectSecrets = value => {
    if (!value || typeof value !== 'object') return
    for (const [key, entry] of Object.entries(value)) {
      if (/email|editor.?key|token|internalNote|unknownField/i.test(key) && typeof entry === 'string' && entry) privateValues.add(entry)
      else collectSecrets(entry)
    }
  }
  collectSecrets(records)
  for (const [index, project] of projects.entries()) {
    const portal = records.clientPortals?.[project.briefId]
    assert.ok(portal?.editorKey, '真实共享记录应包含创作者编辑凭据')
    const probes = { email: `${privateMarker}-portal-${index}@example.test`, internalNote: `${privateMarker}-note-${index}`, unknownField: `${privateMarker}-extra-${index}` }
    for (const value of Object.values(probes)) privateValues.add(value)
    Object.assign(portal, probes)
    Object.assign(portal.brief, probes)
    for (const stage of portal.projectStages) Object.assign(stage, probes)
  }
  const temporaryFile = `${dataFile}.privacy.tmp`
  await writeFile(temporaryFile, JSON.stringify(records), 'utf8')
  await rename(temporaryFile, dataFile)
  for (const [index, project] of projects.entries()) {
    const response = await fetch(`${apiUrl}/api/client-portals/${encodeURIComponent(project.briefId)}`, { signal: AbortSignal.timeout(10_000) })
    if (response.status >= 500) recordBrowserError('http5xx', `HTTP ${response.status} 客户公开 API`)
    assert.equal(response.status, 200, '客户公开 API 应能匿名读取')
    const text = await response.text()
    assertPrivateAbsent(text, '客户公开 API')
    const body = JSON.parse(text)
    assert.deepEqual(Object.keys(body), ['portal'])
    const { portal } = body
    assert.deepEqual(Object.keys(portal).sort(), ['briefId', 'brief', 'projectStages', 'currentStage', 'progressDescription', 'nextStep', 'updatedAt'].sort())
    assert.deepEqual(Object.keys(portal.brief).sort(), ['id', 'clientName', 'idea', 'artworkType', 'size', 'usage', 'deadline'].sort())
    assert.equal(portal.briefId, project.briefId)
    assert.equal(portal.brief.id, project.briefId)
    assert.equal(portal.brief.clientName, samples[index].brief.clientName)
    for (const field of ['currentStage', 'progressDescription', 'nextStep']) assert.equal(portal[field], samples[index][field])
    assert.deepEqual(portal.projectStages.map(({ name, date, description, status }) => ({ name, date, description, status })), samples[index].projectStages)
    for (const stage of portal.projectStages) assert.deepEqual(Object.keys(stage).sort(), ['id', 'name', 'date', 'description', 'status'].sort())
  }
}

async function verifyCustomerPage(page, project, record) {
  await page.goto(project.progressUrl, { waitUntil: 'domcontentloaded' })
  for (const reload of [false, true]) {
    if (reload) await page.reload({ waitUntil: 'domcontentloaded' })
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
    assertPrivateAbsent(await page.content(), '客户页面 DOM', { allowedPublicEmails: ['momo@example.com'] })
    const storage = await page.evaluate(() => ({
      all: JSON.stringify(Object.fromEntries(Object.keys(localStorage).map(key => [key, localStorage.getItem(key)]))),
      briefs: JSON.parse(localStorage.getItem('momo-commission-briefs-v1') || '[]'),
      editorKeys: localStorage.getItem('momo-client-portal-editor-keys-v1'),
    }))
    assertPrivateAbsent(storage.all, '客户页面 localStorage')
    assert.deepEqual(storage.briefs, [], '独立客户上下文不应拥有创作者委托记录')
    assert.equal(storage.editorKeys, null, '独立客户上下文不应拥有编辑凭据')
  }
}

try {
  evidenceDirectory = parseArguments(process.argv.slice(2)) || await mkdtemp(join(tmpdir(), 'momos-ci-recovery-evidence-'))
  await mkdir(evidenceDirectory, { recursive: true })
  runtimeDirectory = await mkdtemp(join(tmpdir(), 'momos-ci-recovery-data-'))
  dataFile = join(runtimeDirectory, 'records.json')
  samples = JSON.parse(await readFile(join(root, 'examples/commission_progress_filter/commission-progress-samples.json'), 'utf8')).records
  assert.equal(samples.length, 3, '应通过界面创建三份合成委托')
  const apiPort = await unusedPort()
  let appPort = await unusedPort()
  while (appPort === apiPort) appPort = await unusedPort()
  apiUrl = `http://127.0.0.1:${apiPort}`
  appUrl = `http://127.0.0.1:${appPort}/momos-atelier/`
  api = startService([join(root, 'scripts/commission-approvals-api.mjs')], {
    APPROVALS_API_HOST: '127.0.0.1', APPROVALS_API_PORT: String(apiPort), APPROVALS_DATA_FILE: dataFile, APPROVALS_CORS_ORIGIN: new URL(appUrl).origin,
  })
  app = startService([join(root, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(appPort), '--strictPort', '--bypass-lock'], { VITE_COMMISSION_APPROVALS_API_URL: apiUrl })
  await waitFor(`${apiUrl}/health`, api, '临时 API')
  await waitFor(appUrl, app, 'Vite 应用')
  completedChecks.push('真实临时 API 和 Vite 已启动，业务接口未模拟')
  browserPath = process.env.CHROMIUM_PATH || chromium.executablePath()
  await access(browserPath)
  browser = await chromium.launch({ headless: true, executablePath: browserPath, args: ['--no-sandbox'] })
  const creatorContext = await newContext()
  const page = await creatorContext.newPage()
  for (const [index, record] of samples.entries()) projects.push(await createCommission(page, record, index + 1))
  completedChecks.push('通过真实表单创建三份委托，并保存每份阶段、进度和下一步')
  await check(page.getByRole('tablist', { name: '按制作阶段筛选', exact: true }).getByRole('tab')).toHaveCount(4)
  await selectPhase(page, 'in-progress', [])
  await screenshot(page, '01-inbox-empty-phase.png')
  await selectPhase(page, 'pending-confirmation', samples)
  for (const project of projects.slice(0, 2)) await page.getByTestId(`inbox-status-${project.briefId}`).selectOption('accepted')
  await selectPhase(page, 'in-progress', samples.slice(0, 2))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await assertPhase(page, 'in-progress', samples.slice(0, 2))
  await screenshot(page, '02-inbox-filter-reloaded.png')
  await page.getByTestId(`delivery-editor-${projects[0].briefId}`).click()
  await page.getByTestId('delivery-upload-input').setInputFiles(join(root, 'public/artwork-delivery-example.svg'))
  await page.getByTestId('delivery-file-select').check()
  await page.getByTestId('delivery-file-final').check()
  await page.getByTestId('delivery-note').fill('仅用于 CI 恢复验证的合成交付。')
  await page.getByTestId('delivery-publish').click()
  await check(page.getByRole('status')).toContainText(/已发布|已保存在此浏览器/)
  await page.getByRole('link', { name: '返回工作台 →', exact: true }).click()
  await selectPhase(page, 'pending-confirmation', [samples[2]])
  await selectPhase(page, 'in-progress', [samples[1]])
  await selectPhase(page, 'awaiting-acceptance', [samples[0]])
  await screenshot(page, '03-inbox-awaiting-acceptance.png')
  await page.getByTestId('commission-delivery-mark-complete').click()
  await assertPhase(page, 'awaiting-acceptance', [])
  await selectPhase(page, 'completed', [samples[0]])
  await page.reload({ waitUntil: 'domcontentloaded' })
  await assertPhase(page, 'completed', [samples[0]])
  await screenshot(page, '04-inbox-completed-reloaded.png')
  completedChecks.push('四类制作阶段及空结果正确；选中阶段和列表结果刷新后保留')
  await verifyPublicApi()
  completedChecks.push('仅向临时 API 文件追加私密探针，匿名客户 API 通过严格字段白名单和隐私检查')
  const customerContext = await newContext()
  const customerPage = await customerContext.newPage()
  for (const [index, project] of projects.entries()) {
    await verifyCustomerPage(customerPage, project, samples[index])
    await screenshot(customerPage, `05-customer-progress-${index + 1}.png`)
  }
  completedChecks.push('独立客户上下文打开并刷新三份进度页；DOM 和 localStorage 均无私密字段或编辑凭据')
  await delay(200)
  assert.deepEqual(browserErrorCounts, { console: 0, page: 0, http5xx: 0 }, '所有页面必须无 console.error、pageerror 或 HTTP 5xx')
} catch (error) {
  failure = error
} finally {
  if (!evidenceDirectory) evidenceDirectory = await mkdtemp(join(tmpdir(), 'momos-ci-recovery-evidence-'))
  if (!failure && Object.values(browserErrorCounts).some(Boolean)) failure = new Error('浏览器错误检查失败，请查看 browser-errors.json')
  if (failure) {
    const page = [...pages].reverse().find(candidate => !candidate.isClosed())
    if (page) {
      try { await screenshot(page, 'failure.png') } catch (error) { cleanupErrors.push(`失败截图保存失败：${error.message}`) }
    }
  }
  for (const [label, close] of [
    ...contexts.map((context, index) => [`浏览器上下文 ${index + 1}`, () => context.close()]),
    ['浏览器', () => browser?.close()],
    ['Vite 服务', () => stopService(app)],
    ['临时 API', () => stopService(api)],
    ['临时业务数据', () => runtimeDirectory ? rm(runtimeDirectory, { recursive: true, force: true }) : undefined],
  ]) {
    try { await close() } catch (error) { cleanupErrors.push(`${label}清理失败：${error.message}`) }
  }
  if (!failure && (cleanupErrors.length || Object.values(browserErrorCounts).some(Boolean))) failure = new Error('浏览器或清理检查失败，请查看证据')
  for (const [name, content] of [
    ['api-output.txt', api?.getOutput() || '临时 API 尚未启动。\n'],
    ['vite-output.txt', app?.getOutput() || 'Vite 尚未启动。\n'],
    ['browser-errors.json', json({ counts: browserErrorCounts, ...browserErrors })],
    ['log-summary.txt', `${failure ? '失败' : '通过'}：Momos CI 恢复烟测\n${completedChecks.join('\n')}\n浏览器错误计数：${JSON.stringify(browserErrorCounts)}\n清理错误：${cleanupErrors.length}\n${failure ? redact(failure.stack || failure.message) : '无错误'}\n`],
  ]) {
    try { await writeFile(join(evidenceDirectory, name), redact(content), 'utf8') } catch (error) { cleanupErrors.push(`证据 ${name} 写入失败：${error.message}`) }
  }
  if (!failure && cleanupErrors.length) failure = new Error('证据写入失败')
  const result = {
    status: failure ? 'failed' : 'passed', startedAt, finishedAt: new Date().toISOString(), evidenceDirectory,
    appUrl, apiUrl, browserPath, sampleCommissionCount: projects.length,
    constraints: { realApi: true, realViteApp: true, browserInstallAttempted: false, apiMocksUsed: false, businessDataCreatedThroughUi: true, privateProbeOnly: true },
    completedChecks, screenshots,
    artifacts: ['result.json', 'browser-errors.json', 'log-summary.txt', 'api-output.txt', 'vite-output.txt', ...screenshots],
    errors: { counts: browserErrorCounts, ...browserErrors, cleanup: cleanupErrors },
    cleanup: { apiStopped: !api?.child.pid || api.child.exitCode !== null || api.child.signalCode !== null, viteStopped: !app?.child.pid || app.child.exitCode !== null || app.child.signalCode !== null, temporaryDataRemoved: !runtimeDirectory || !cleanupErrors.some(error => error.startsWith('临时业务数据')) },
    failure: failure ? { message: failure.message, stack: failure.stack } : null,
  }
  try {
    await writeFile(join(evidenceDirectory, 'result.json'), json(result), 'utf8')
  } catch (error) {
    failure ||= error
    result.status = 'failed'
    result.failure = { message: error.message }
  }
  console.log(json(result).trimEnd())
}

if (failure) {
  process.stderr.write(`Momos CI 恢复烟测失败；证据目录：${redact(evidenceDirectory)}\n`)
  process.exitCode = 1
}
