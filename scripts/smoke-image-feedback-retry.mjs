#!/usr/bin/env node
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect as playwrightExpect } from '@playwright/test'

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log([
    '图片反馈失败重试浏览器回归检查（临时 API 测试夹具）',
    '用法：npm run smoke:image-feedback-retry',
    '启动临时 Vite 与交付 API，上传仓库 SVG 示例，再由脚本直接 POST readOnly: false 创建测试画廊。',
    '不使用正式本地应用、客户真实图片或已有客户链接，不能代替正式入口验收；不改变只读发布默认。',
    '验证断网提交后保留图片选择和文字、不自动重试、恢复网络后手动重试，以及独立浏览器上下文中的正常提交。',
    '截图和脱敏 results.json 写入 IMAGE_FEEDBACK_RETRY_EVIDENCE_DIR（默认 $TMPDIR/image-feedback-retry）。',
    '运行目录使用系统临时目录；复用 Playwright 已安装的 Chromium，或通过 CHROMIUM_PATH 指定现有浏览器。',
  ].join('\n'))
  process.exit(0)
}

const expect = playwrightExpect.configure({ timeout: 15_000 })
const root = fileURLToPath(new URL('../', import.meta.url))
const artworkPath = join(root, 'public/artwork-delivery-example.svg')
const excludedArtworkPath = join(root, 'public/artwork-review-example.svg')
const evidenceDirectory = resolve(process.env.IMAGE_FEEDBACK_RETRY_EVIDENCE_DIR || join(tmpdir(), 'image-feedback-retry'))
const failedFeedbackText = '请保留当前构图，把窗边的高光调得柔和一些。断网后这段意见应当完整保留。'
const retryFeedback = `${failedFeedbackText}\n恢复联网后补充：请保持窗帘的暖色，不需要调整人物。`
const normalFeedback = '图片已完整查看，色彩和构图都符合预期，可以确认成品。'
const expectedNetworkError = 'net::ERR_INTERNET_DISCONNECTED'
const diagnostics = { pageErrors: [], consoleErrors: [], serverErrors: [], requestFailures: [], expectedOfflineFailures: [], expectedOfflineConsoleErrors: [] }
const feedbackRequests = []
const services = []
const result = {
  status: 'running',
  startedAt: new Date().toISOString(),
  commit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  trackedWorktreeDirty: Boolean(execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: root, encoding: 'utf8' }).trim()),
  verificationScope: 'temporary-api-fixture-only',
  validatesFormalEntry: false,
  artworkSource: 'repository-svg-fixtures',
  usesRealApi: true,
  usesNetworkMocks: false,
  preservesReadOnlyDefault: true,
  checks: [],
  screenshots: [],
  feedbackRequests,
  diagnostics,
}
let runtimeDirectory
let browser
let activePage
let apiBaseUrl
let baseUrl
let offlineFeedbackUrl = ''
let phase = 'setup'
let failure

function sanitize(value) {
  return JSON.parse(JSON.stringify(value, (key, entry) => {
    if (/^(token|shareToken|editorKey|dataUrl)$/i.test(key)) return '[redacted]'
    if (typeof entry !== 'string') return entry
    return entry
      .replace(/\b[a-f0-9]{64}\b/gi, '[redacted-token]')
      .replace(/data:[^,\s"']+,[^\s"'<>]+/gi, '[redacted-image]')
  }))
}

function check(name) {
  result.checks.push(name)
  console.log(`PASS ${name}`)
}

async function unusedPort() {
  const probe = createServer()
  await new Promise((resolveListen, reject) => {
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', resolveListen)
  })
  const { port } = probe.address()
  await new Promise((resolveClose, reject) => probe.close(error => error ? reject(error) : resolveClose()))
  return port
}

function startService(name, argumentsList, environment) {
  const child = spawn(process.execPath, argumentsList, {
    cwd: root,
    env: { ...process.env, ...environment },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const service = { name, child, output: '', startupError: null }
  child.once('error', error => { service.startupError = error })
  const capture = chunk => { service.output = `${service.output}${chunk}`.slice(-50_000) }
  child.stdout.setEncoding('utf8').on('data', capture)
  child.stderr.setEncoding('utf8').on('data', capture)
  services.push(service)
  return service
}

async function waitForService(url, service) {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    if (service.startupError) throw service.startupError
    if (service.child.exitCode !== null || service.child.signalCode !== null) {
      throw new Error(`${service.name} exited before becoming ready.\n${service.output}`)
    }
    let response
    try {
      response = await fetch(url, { signal: AbortSignal.timeout(2_000) })
    } catch (error) {
      if (error.cause?.code !== 'ECONNREFUSED' && error.name !== 'TimeoutError') throw error
    }
    if (response?.ok) return
    if (response?.status >= 500) throw new Error(`${service.name} returned HTTP ${response.status}`)
    await delay(200)
  }
  throw new Error(`${service.name} did not become ready.\n${service.output}`)
}

async function stopService(service) {
  const { child } = service
  if (child.exitCode !== null || child.signalCode !== null || service.startupError) return
  await new Promise((resolveExit, reject) => {
    const forceKill = setTimeout(() => child.kill('SIGKILL'), 5_000)
    const deadline = setTimeout(() => reject(new Error(`${service.name} did not stop`)), 10_000)
    child.once('exit', () => {
      clearTimeout(forceKill)
      clearTimeout(deadline)
      resolveExit()
    })
    child.kill('SIGTERM')
  })
}

function observeContext(context, label) {
  context.on('page', page => {
    page.on('pageerror', error => diagnostics.pageErrors.push({ context: label, message: error.stack || error.message }))
    page.on('console', message => {
      if (message.type() !== 'error') return
      const entry = { context: label, message: message.text(), url: message.location().url }
      if (phase === 'offline-submit' && label === 'retry'
        && entry.url === offlineFeedbackUrl
        && entry.message === `Failed to load resource: ${expectedNetworkError}`
        && diagnostics.expectedOfflineConsoleErrors.length === 0) {
        diagnostics.expectedOfflineConsoleErrors.push(entry)
      } else {
        diagnostics.consoleErrors.push(entry)
      }
    })
  })
  context.on('request', request => {
    if (request.method() !== 'POST' || !/^\/api\/deliveries\/[^/]+\/feedback$/.test(new URL(request.url()).pathname)) return
    feedbackRequests.push({ context: label, phase, method: request.method(), url: request.url(), body: request.postData() })
  })
  context.on('requestfailed', request => {
    const entry = { context: label, method: request.method(), url: request.url(), error: request.failure()?.errorText }
    if (phase === 'offline-submit' && label === 'retry' && request.method() === 'POST'
      && request.url() === offlineFeedbackUrl && entry.error === expectedNetworkError
      && diagnostics.expectedOfflineFailures.length === 0) {
      diagnostics.expectedOfflineFailures.push(entry)
    } else {
      diagnostics.requestFailures.push(entry)
    }
  })
  context.on('response', response => {
    if (response.status() >= 500) diagnostics.serverErrors.push({ context: label, url: response.url(), status: response.status() })
  })
}

function assertNoUnexpectedErrors() {
  for (const key of ['pageErrors', 'consoleErrors', 'serverErrors', 'requestFailures']) {
    assert.deepEqual(sanitize(diagnostics[key]), [], `Unexpected browser diagnostics: ${key}`)
  }
}

async function apiRequest(path, options = {}) {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
    signal: AbortSignal.timeout(10_000),
  })
  assert.equal(response.status, options.method === 'POST' ? 201 : 200, `Real API request ${options.method || 'GET'} ${path} succeeds`)
  return response.json()
}

async function screenshot(page, filename) {
  await page.screenshot({ path: join(evidenceDirectory, filename), fullPage: true })
  result.screenshots.push(filename)
}

async function uploadArtwork(context) {
  const page = await context.newPage()
  activePage = page
  await page.goto(`${baseUrl}#/commission`)
  await page.getByLabel(/语言|Language|言語/).selectOption('zh-CN')
  await page.getByTestId('commission-name').fill('图片反馈重试冒烟客户')
  await page.getByTestId('commission-email').fill('image-feedback-retry@example.test')
  await page.getByTestId('commission-idea').fill('使用仓库示例插画验证临时 API 夹具的反馈重试，不代表客户真实图片验收。')
  await page.getByTestId('submit-commission').click()
  await expect(page.getByRole('status').filter({ hasText: '已保存到画室收件箱。艺术家回复前，这只是需求简报与参考估价。' })).toBeVisible()
  await page.goto(`${baseUrl}#/commission-inbox`)
  const brief = page.getByTestId('commission-inbox-item').filter({ hasText: '图片反馈重试冒烟客户' })
  const editorLink = brief.locator('[data-testid^="delivery-editor-"]')
  await expect(editorLink).toBeVisible({ timeout: 60_000 })
  const projectId = (await editorLink.getAttribute('href')).split('/').at(-1)
  await brief.getByTestId(`inbox-status-${projectId}`).selectOption('accepted')
  await page.getByTestId('inbox-filter-accepted').click()
  await page.getByTestId(`delivery-editor-${projectId}`).click()
  await expect(page.getByTestId('delivery-editor')).toBeVisible()
  await page.getByTestId('delivery-upload-input').setInputFiles([artworkPath, excludedArtworkPath])
  const chosenFile = page.locator('.available-file').filter({ hasText: 'artwork-delivery-example.svg' }).getByTestId('delivery-file-select')
  const excludedFile = page.locator('.available-file').filter({ hasText: 'artwork-review-example.svg' }).getByTestId('delivery-file-select')
  await expect(chosenFile).toBeChecked()
  await chosenFile.uncheck()
  await chosenFile.check()
  await excludedFile.uncheck()
  await page.getByTestId('delivery-file-final').check()
  const draft = await page.evaluate(async id => {
    const { getDelivery } = await import('/momos-atelier/src/features/delivery-gallery/store.js')
    return getDelivery(id)
  }, projectId)
  assert.equal(draft.readOnly, true, 'The creator read-only default remains unchanged')
  assert.equal(draft.deliverables.length, 1, 'Only the artwork selected through the creator UI is included')
  assert.equal(draft.deliverables[0].name, 'artwork-delivery-example.svg')
  assert.equal(draft.deliverables[0].isFinal, true, 'The creator marks the selected artwork as final')
  const artworkBytes = await readFile(artworkPath)
  assert.deepEqual(Buffer.from(draft.deliverables[0].dataUrl.split(',')[1], 'base64'), artworkBytes, 'The actual uploaded image bytes reach the gallery payload')
  check('Creator uploads local artwork, explicitly selects it, and preserves the read-only publishing default')
  return draft
}

async function createFeedbackGallery(draft, title) {
  const payload = { ...draft, title, readOnly: false, published: true }
  delete payload.editorKey
  delete payload.shareToken
  const { delivery } = await apiRequest('/api/deliveries', { method: 'POST', body: JSON.stringify(payload) })
  assert.match(delivery.token, /^[a-f0-9]{64}$/)
  assert.equal(delivery.gallery.readOnly, false)
  assert.deepEqual(delivery.gallery.deliverables[0].dataUrl, draft.deliverables[0].dataUrl)
  assert.equal(delivery.submissions.length, 0)
  return delivery
}

async function openGallery(context, delivery) {
  const page = await context.newPage()
  activePage = page
  await page.goto(`${baseUrl}#/delivery/${encodeURIComponent(delivery.gallery.projectId)}?token=${delivery.token}`)
  await page.getByLabel(/语言|Language|言語/).selectOption('zh-CN')
  await expect(page.getByTestId('delivery-gallery')).toBeVisible()
  await expect(page.getByTestId('delivery-feedback')).toBeVisible()
  await expect(page.getByTestId('delivery-image-preview')).toHaveCount(1)
  const image = page.getByTestId('delivery-image-preview').locator('img')
  await expect(image).toBeVisible()
  await image.evaluate(element => element.decode())
  assert.ok(await image.evaluate(element => element.complete && element.naturalWidth > 0), 'The client loads the uploaded image')
  await page.getByTestId('delivery-image-preview').click()
  const fullImage = page.getByTestId('delivery-image-full')
  await expect(fullImage).toBeVisible()
  await fullImage.evaluate(element => element.decode())
  await page.getByTestId('delivery-image-close').click()
  await expect(page.getByTestId('delivery-image-dialog')).not.toBeVisible()
  await page.getByTestId(`shortlist-artwork-${delivery.gallery.deliverables[0].id}`).check()
  return page
}

async function readFeedback(delivery) {
  return (await apiRequest(`/api/deliveries/${delivery.token}/feedback`)).feedback
}

async function verifySubmission(delivery, decision, feedback, responseDelivery) {
  assert.equal(responseDelivery.status, decision)
  assert.equal(responseDelivery.feedback, feedback)
  assert.equal(responseDelivery.submissions.length, 1)
  const submission = responseDelivery.submissions[0]
  assert.equal(submission.decision, decision)
  assert.equal(submission.feedback, feedback)
  assert.ok(Number.isFinite(Date.parse(submission.submittedAt)), 'The API returns a real submission timestamp')
  const storedFeedback = await readFeedback(delivery)
  assert.equal(storedFeedback.status, decision)
  assert.equal(storedFeedback.feedback, feedback)
  assert.deepEqual(storedFeedback.submissions, responseDelivery.submissions, 'The feedback GET returns the real POST result')
  const records = JSON.parse(await readFile(join(runtimeDirectory, 'records.json'), 'utf8'))
  assert.equal(records.deliveries[delivery.token].status, decision)
  assert.equal(records.deliveries[delivery.token].feedback, feedback)
  assert.deepEqual(records.deliveries[delivery.token].submissions, responseDelivery.submissions, 'The real API persists exactly one matching submission to disk')
  return { decision, feedback, submissionCount: storedFeedback.submissions.length, diskSubmissionCount: records.deliveries[delivery.token].submissions.length }
}

async function expectSuccessfulFeedback(page, decision, feedback) {
  await expect(page.getByTestId('delivery-feedback-status')).toHaveText(decision === 'approved' ? '已确认成品' : '需要修改')
  await expect(page.getByTestId(/^delivery-feedback-submission-\d+$/)).toHaveCount(1)
  await expect(page.getByTestId('delivery-feedback-submission-content-0')).toHaveText(feedback)
  await expect(page.getByTestId('delivery-feedback-error')).toHaveCount(0)
  await expect(page.getByTestId('delivery-feedback-retry')).toHaveCount(0)
  await expect(page.getByRole('status').filter({ hasText: decision === 'approved' ? '已确认成品，感谢你的委托。' : '修改意见已发送给艺术家。' })).toBeVisible()
}

try {
  await mkdir(evidenceDirectory, { recursive: true })
  await mkdir(tmpdir(), { recursive: true })
  runtimeDirectory = await mkdtemp(join(tmpdir(), 'image-feedback-retry-runtime-'))
  const apiPort = await unusedPort()
  apiBaseUrl = `http://127.0.0.1:${apiPort}`
  const api = startService('API', [join(root, 'scripts/commission-approvals-api.mjs')], {
    APPROVALS_API_HOST: '127.0.0.1',
    APPROVALS_API_PORT: String(apiPort),
    APPROVALS_DATA_FILE: join(runtimeDirectory, 'records.json'),
    APPROVALS_CORS_ORIGIN: '*',
  })
  await waitForService(`${apiBaseUrl}/health`, api)
  const appPort = await unusedPort()
  baseUrl = `http://127.0.0.1:${appPort}/momos-atelier/`
  const app = startService('Vite', [
    join(root, 'node_modules/vite/bin/vite.js'),
    '--host', '127.0.0.1', '--port', String(appPort), '--strictPort', '--bypass-lock',
  ], { VITE_COMMISSION_APPROVALS_API_URL: apiBaseUrl })
  await waitForService(baseUrl, app)
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  })
  const contextOptions = { viewport: { width: 1440, height: 1100 }, serviceWorkers: 'block' }
  const creatorContext = await browser.newContext(contextOptions)
  observeContext(creatorContext, 'creator')
  const draft = await uploadArtwork(creatorContext)
  const retryDelivery = await createFeedbackGallery(draft, '图片反馈 · 离线失败与手动重试')
  const normalDelivery = await createFeedbackGallery(draft, '图片反馈 · 独立上下文正常提交')
  check('Real API creates writable test records from the uploaded artwork without changing product defaults')

  const retryContext = await browser.newContext(contextOptions)
  observeContext(retryContext, 'retry')
  const retryPage = await openGallery(retryContext, retryDelivery)
  const feedbackNote = retryPage.getByTestId('delivery-feedback-note')
  const selectedArtwork = retryPage.getByTestId(`shortlist-artwork-${retryDelivery.gallery.deliverables[0].id}`)
  await feedbackNote.fill(failedFeedbackText)
  await expect(retryPage.getByTestId('delivery-feedback-retry')).toHaveCount(0)
  offlineFeedbackUrl = `${apiBaseUrl}/api/deliveries/${retryDelivery.token}/feedback`
  await retryPage.waitForLoadState('networkidle')
  phase = 'offline-submit'
  await retryContext.setOffline(true)
  await retryPage.getByTestId('delivery-feedback-changes').click()
  await expect(retryPage.getByTestId('delivery-feedback-error')).toBeVisible()
  await expect(retryPage.getByTestId('delivery-feedback-error')).toHaveText('反馈未能提交：网络连接失败，请检查网络后重试。')
  await expect(retryPage.getByTestId('delivery-feedback-retry')).toBeVisible()
  await expect(retryPage.getByTestId('delivery-feedback-retry')).toHaveText('重试提交反馈')
  await expect(feedbackNote).toHaveValue(failedFeedbackText)
  await expect(selectedArtwork).toBeChecked()
  const preservedImage = retryPage.getByTestId('delivery-image-preview').locator('img')
  await expect(preservedImage).toBeVisible()
  await preservedImage.evaluate(element => element.decode())
  assert.ok(await preservedImage.evaluate(element => element.complete && element.naturalWidth > 0), 'The client image remains loaded after a failed submission')
  await expect(retryPage.getByTestId('delivery-feedback-status')).toHaveCount(0)
  await expect(retryPage.getByTestId('delivery-feedback-history')).toHaveCount(0)
  await expect(retryPage.getByTestId('delivery-feedback-changes')).toBeEnabled()
  await delay(1_000)
  assert.equal(feedbackRequests.length, 1, 'A failed submission is not retried automatically while offline')
  assert.equal(diagnostics.expectedOfflineFailures.length, 1, 'Only the intended offline POST fails')
  assert.ok(diagnostics.expectedOfflineConsoleErrors.length <= 1)
  assertNoUnexpectedErrors()
  const failedFeedback = await readFeedback(retryDelivery)
  assert.equal(failedFeedback.status, 'pending')
  assert.equal(failedFeedback.submissions.length, 0, 'The failed offline submission did not reach the API')
  await screenshot(retryPage, 'failed-preserved.png')
  check('Offline submission shows failure and preserves the text, selected image, and explicit retry action')

  phase = 'reconnected-before-retry'
  await retryContext.setOffline(false)
  await delay(1_000)
  assert.equal(feedbackRequests.length, 1, 'Reconnecting does not automatically resubmit feedback')
  assert.equal((await readFeedback(retryDelivery)).submissions.length, 0)
  await expect(feedbackNote).toHaveValue(failedFeedbackText)
  await expect(selectedArtwork).toBeChecked()
  check('Restoring connectivity does not automatically retry the failed submission')

  phase = 'manual-retry'
  await feedbackNote.fill(retryFeedback)
  await expect(retryPage.getByTestId('delivery-feedback-retry')).toBeVisible()
  const retryResponsePromise = retryPage.waitForResponse(response => response.url() === offlineFeedbackUrl && response.request().method() === 'POST')
  await retryPage.getByTestId('delivery-feedback-retry').click()
  const retryResponse = await retryResponsePromise
  assert.equal(retryResponse.status(), 200)
  const retryResponseDelivery = (await retryResponse.json()).delivery
  await expectSuccessfulFeedback(retryPage, 'changes-requested', retryFeedback)
  await expect(selectedArtwork).toBeChecked()
  await delay(1_000)
  assert.equal(feedbackRequests.length, 2, 'The manual retry sends exactly one additional POST')
  assert.deepEqual(JSON.parse(feedbackRequests[0].body), { decision: 'changes-requested', feedback: failedFeedbackText })
  assert.deepEqual(JSON.parse(feedbackRequests[1].body), { decision: 'changes-requested', feedback: retryFeedback }, 'The retry preserves the failed decision while sending the latest feedback text')
  result.retry = await verifySubmission(retryDelivery, 'changes-requested', retryFeedback, retryResponseDelivery)
  result.retry.postAttempts = feedbackRequests.length
  result.retry.offlineFailures = diagnostics.expectedOfflineFailures.length
  await screenshot(retryPage, 'retry-success.png')
  check('Explicit retry sends the failed decision and latest text once, yielding exactly one API and disk submission')

  phase = 'normal-submit'
  const normalContext = await browser.newContext(contextOptions)
  observeContext(normalContext, 'normal')
  const normalPage = await openGallery(normalContext, normalDelivery)
  await normalPage.getByTestId('delivery-feedback-note').fill(normalFeedback)
  const normalFeedbackUrl = `${apiBaseUrl}/api/deliveries/${normalDelivery.token}/feedback`
  const normalResponsePromise = normalPage.waitForResponse(response => response.url() === normalFeedbackUrl && response.request().method() === 'POST')
  await normalPage.getByTestId('delivery-feedback-approve').click()
  const normalResponse = await normalResponsePromise
  assert.equal(normalResponse.status(), 200)
  await expectSuccessfulFeedback(normalPage, 'approved', normalFeedback)
  result.normal = await verifySubmission(normalDelivery, 'approved', normalFeedback, (await normalResponse.json()).delivery)
  const normalRequests = feedbackRequests.filter(request => request.context === 'normal')
  assert.equal(normalRequests.length, 1)
  assert.deepEqual(JSON.parse(normalRequests[0].body), { decision: 'approved', feedback: normalFeedback })
  result.normal.postAttempts = normalRequests.length
  await screenshot(normalPage, 'normal-success.png')
  check('A fresh browser context submits an ordinary approval once and persists its text')

  await normalPage.waitForLoadState('networkidle')
  assertNoUnexpectedErrors()
  assert.equal(diagnostics.expectedOfflineFailures.length, 1)
  const finalRecords = JSON.parse(await readFile(join(runtimeDirectory, 'records.json'), 'utf8'))
  assert.equal(Object.keys(finalRecords.deliveries).length, 2)
  assert.equal(finalRecords.deliveries[retryDelivery.token].submissions.length, 1)
  assert.equal(finalRecords.deliveries[normalDelivery.token].submissions.length, 1)
  check('No unexpected page errors, console errors, failed requests, or HTTP 5xx responses occur')
  result.status = 'passed'
} catch (error) {
  failure = error
  result.status = 'failed'
  result.error = error.stack || error.message
  result.serviceOutput = services.map(service => ({ name: service.name, output: service.output }))
  if (activePage && !activePage.isClosed()) {
    try {
      await screenshot(activePage, 'unexpected-failure.png')
    } catch (screenshotError) {
      result.screenshotError = screenshotError.message
    }
  }
} finally {
  const cleanupErrors = []
  try {
    await browser?.close()
  } catch (error) {
    cleanupErrors.push(error.message)
  }
  const cleanupResults = await Promise.allSettled(services.map(service => stopService(service)))
  cleanupErrors.push(...cleanupResults.filter(entry => entry.status === 'rejected').map(entry => entry.reason?.message || String(entry.reason)))
  if (runtimeDirectory) {
    try {
      await rm(runtimeDirectory, { recursive: true, force: true })
    } catch (error) {
      cleanupErrors.push(error.message)
    }
  }
  if (cleanupErrors.length) {
    result.cleanupErrors = cleanupErrors
    result.status = 'failed'
    failure ||= new Error('Temporary smoke resources could not be cleaned up')
  }
  try {
    assertNoUnexpectedErrors()
  } catch (error) {
    result.status = 'failed'
    result.error ||= error.message
    failure ||= error
  }
  result.finishedAt = new Date().toISOString()
  await mkdir(evidenceDirectory, { recursive: true })
  await writeFile(join(evidenceDirectory, 'results.json'), `${JSON.stringify(sanitize(result), null, 2)}\n`)
}

if (failure) {
  console.error(sanitize({ error: failure.stack || failure.message }).error)
  console.error(`图片反馈失败重试冒烟未通过，证据：${evidenceDirectory}`)
  process.exitCode = 1
} else {
  console.log(`图片反馈失败重试冒烟通过，证据：${evidenceDirectory}`)
}
