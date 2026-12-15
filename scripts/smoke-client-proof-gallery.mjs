import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const clientName = '校稿冒烟客户'
const clientEmail = 'proof@example.test'
const artworkPaths = ['artwork-delivery-example.svg', 'artwork-palette-smoke.svg']
  .map(name => join(root, 'public', name))

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：npm run smoke:client-proof-gallery\n启动临时共享 API 和真实应用，验证委托创建、附件内容、客户选稿、刷新及 API 重启恢复。\n证据默认保存在系统临时目录，可通过 PROOF_GALLERY_EVIDENCE_DIR 指定保留目录。')
  process.exit(0)
}

const runStartedAt = new Date().toISOString()
const evidenceDirectory = process.env.PROOF_GALLERY_EVIDENCE_DIR
  ? resolve(process.env.PROOF_GALLERY_EVIDENCE_DIR)
  : await mkdtemp(join(tmpdir(), 'client-proof-gallery-evidence-'))
await mkdir(evidenceDirectory, { recursive: true })
const artworkSources = await Promise.all(artworkPaths.map(async path => {
  const bytes = await readFile(path)
  return { name: basename(path), bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }
}))
const events = []
const serviceLogs = { api: [], vite: [] }
const serviceRuns = []
const browserErrors = { consoleErrors: [], pageErrors: [], http5xx: [] }
const networkResponses = []
const imageContentChecks = []
const screenshots = []

function record(message) {
  const line = `${new Date().toISOString()} ${message}`
  events.push(line)
  console.log(`[校稿证据] ${message}`)
}

function captureProcessOutput(child, label) {
  const run = { service: label, pid: child.pid, startedAt: new Date().toISOString(), exitCode: null, signal: null }
  serviceRuns.push(run)
  serviceLogs[label].push(`进程 ${child.pid} 启动于 ${run.startedAt}\n`)
  record(`${label} 服务进程已创建，进程号 ${child.pid}`)
  for (const [streamName, stream] of [['stdout', child.stdout], ['stderr', child.stderr]]) {
    stream.on('data', chunk => {
      const text = chunk.toString()
      serviceLogs[label].push(`[${streamName}] ${text}`)
      process[streamName].write(text)
    })
  }
  child.on('error', error => record(`${label} 进程错误：${error.message}`))
  child.on('close', (code, signal) => {
    Object.assign(run, { exitCode: code, signal, stoppedAt: new Date().toISOString() })
    serviceLogs[label].push(`进程 ${child.pid} 已停止，退出码 ${code}，信号 ${signal}\n`)
    record(`${label} 服务进程 ${child.pid} 已停止`)
  })
  return child
}

function redactedShareRoute(shareUrl) {
  return shareUrl ? shareUrl.replace(/(#\/proof-gallery\/|\/api\/proof-galleries\/)[^/?#]+/g, '$1<隔离令牌>') : null
}

function observePage(page, session) {
  page.on('console', message => {
    if (message.type() === 'error') browserErrors.consoleErrors.push({ session, message: message.text() })
  })
  page.on('pageerror', error => browserErrors.pageErrors.push({ session, message: error.message }))
  page.on('response', response => {
    if (!response.url().startsWith('http')) return
    const entry = {
      session,
      method: response.request().method(),
      url: redactedShareRoute(response.url()),
      status: response.status(),
    }
    networkResponses.push(entry)
    if (entry.status >= 500) browserErrors.http5xx.push(entry)
  })
}

async function captureScreenshot(page, name) {
  await page.screenshot({ path: join(evidenceDirectory, name), fullPage: true })
  screenshots.push(name)
}

async function unusedPort() {
  const server = createServer()
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const { port } = server.address()
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  return port
}

async function waitFor(url, child) {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`服务提前退出：${child.exitCode ?? child.signalCode}`)
    }
    try {
      if ((await fetch(url)).ok) return
    } catch { /* 等待服务启动。 */ }
    await delay(200)
  }
  throw new Error(`服务启动超时：${url}`)
}

async function openCommissionInbox(page) {
  await page.locator('a[href="#/commission-inbox"]').first().click()
  await page.waitForURL(/#\/commission-inbox$/)
  await expect(page.getByRole('heading', { name: '委托工作台' })).toBeVisible()
}

async function expectGalleryImagesLoaded(page, artworkIds, phase) {
  await expect(page.getByTestId(/^proof-image-/)).toHaveCount(artworkSources.length)
  const images = []
  for (const id of artworkIds) {
    const image = page.getByTestId(`proof-image-${id}`)
    await expect(image).toBeVisible()
    await expect.poll(() => image.evaluate(element => element.complete && element.naturalWidth > 0 && element.naturalHeight > 0)).toBe(true)
    const actual = await image.evaluate(async element => {
      const response = await fetch(element.currentSrc)
      if (!response.ok) throw new Error(`图片读取失败，状态码 ${response.status}`)
      const bytes = await response.arrayBuffer()
      const digest = await crypto.subtle.digest('SHA-256', bytes)
      return {
        name: element.alt,
        bytes: bytes.byteLength,
        sha256: Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join(''),
        width: element.naturalWidth,
        height: element.naturalHeight,
      }
    })
    const expected = artworkSources.find(source => source.name === actual.name)
    assert.ok(expected, `客户图片 ${actual.name} 对应本次上传的作品`)
    assert.equal(actual.bytes, expected.bytes, `${phase}的 ${actual.name} 字节数与原始文件一致`)
    assert.equal(actual.sha256, expected.sha256, `${phase}的 ${actual.name} 内容与原始文件一致`)
    images.push({ artworkId: id, ...actual })
  }
  assert.deepEqual(images.map(image => image.name).sort(), artworkSources.map(source => source.name).sort(), '客户画廊包含本次上传的两张不同作品')
  imageContentChecks.push({ phase, images })
}

async function stopProcess(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  const exited = new Promise(resolve => child.once('close', resolve))
  child.kill('SIGTERM')
  await Promise.race([exited, delay(5_000, undefined, { ref: false })])
  if (child.exitCode === null && child.signalCode === null) {
    child.kill('SIGKILL')
    await exited
  }
}

const runtimeDirectory = await mkdtemp(join(tmpdir(), 'client-proof-gallery-smoke-'))
const dataFile = join(runtimeDirectory, 'records.json')
const apiPort = await unusedPort()
let appPort = await unusedPort()
while (appPort === apiPort) appPort = await unusedPort()
const apiUrl = `http://127.0.0.1:${apiPort}`
const baseUrl = `http://127.0.0.1:${appPort}/momos-atelier/`
function startApi() {
  return captureProcessOutput(spawn(process.execPath, [join(root, 'scripts/commission-approvals-api.mjs')], {
    cwd: root,
    env: {
      ...process.env,
      APPROVALS_API_HOST: '127.0.0.1',
      APPROVALS_API_PORT: String(apiPort),
      APPROVALS_DATA_FILE: dataFile,
      APPROVALS_CORS_ORIGIN: new URL(baseUrl).origin,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  }), 'api')
}
let apiProcess = startApi()
const appProcess = captureProcessOutput(spawn(process.execPath, [
  join(root, 'node_modules/vite/bin/vite.js'),
  '--host', '127.0.0.1', '--port', String(appPort), '--strictPort', '--bypass-lock',
], {
  cwd: root,
  env: { ...process.env, VITE_COMMISSION_APPROVALS_API_URL: apiUrl },
  stdio: ['ignore', 'pipe', 'pipe'],
}), 'vite')
let browser
let briefId = null
let shareUrl = ''
let artworkIds = []
let refreshVerified = false
let restartVerified = false
let creatorSummaryVerified = false
let runtimeRemoved = false
let passed = false
let failure = null

try {
  record(`隔离数据文件 ${dataFile}，API 端口 ${apiPort}，应用端口 ${appPort}`)
  record(`证据保存目录 ${evidenceDirectory}`)
  await Promise.all([waitFor(`${apiUrl}/health`, apiProcess), waitFor(baseUrl, appProcess)])
  record('API 健康检查和真实应用入口均已打开')
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  })
  const creatorContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const clientContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const creatorPage = await creatorContext.newPage()
  observePage(creatorPage, '创作者')
  await creatorPage.emulateMedia({ reducedMotion: 'reduce' })
  await creatorPage.goto(`${baseUrl}#/commission`)
  await creatorPage.getByLabel(/语言|Language|言語/).selectOption('zh-CN')
  await creatorPage.getByTestId('commission-name').fill(clientName)
  await creatorPage.getByTestId('commission-email').fill(clientEmail)
  await creatorPage.getByTestId('commission-idea').fill('绘制两张云端花园候选插画，请客户逐张校稿并选定最终作品。')
  await creatorPage.getByTestId('submit-commission').click()
  await expect(creatorPage.getByRole('status')).toContainText('已保存')
  record('创作者真实浏览器已创建隔离委托')

  await openCommissionInbox(creatorPage)
  const brief = creatorPage.getByTestId('commission-inbox-item').filter({ hasText: clientName })
  await expect(brief).toContainText(clientEmail)
  const editorLink = brief.locator('[data-testid^="delivery-editor-"]')
  briefId = (await editorLink.getAttribute('data-testid')).slice('delivery-editor-'.length)
  const status = creatorPage.getByTestId(`inbox-status-${briefId}`)
  await status.selectOption('discussing')
  await creatorPage.getByTestId('inbox-filter-discussing').click()
  await expect(brief).toContainText('沟通中')
  await status.selectOption('accepted')
  await creatorPage.getByTestId('inbox-filter-accepted').click()

  const stages = brief.getByTestId('commission-stages')
  await stages.getByTestId('stage-add').click()
  await stages.getByTestId('stage-name-0').fill('客户校稿')
  await stages.getByTestId('stage-note-0').fill('查看候选作品并选定最终版本。')
  await stages.getByTestId('stage-status-0').selectOption('complete')
  await stages.getByTestId('stage-save').click()
  await expect(stages.getByTestId('stage-save-state')).toContainText('阶段已同步到共享委托')
  record('委托阶段已通过共享 API 同步')

  await editorLink.click()
  await creatorPage.getByTestId('delivery-upload-input').setInputFiles(artworkPaths)
  await expect(creatorPage.getByTestId('delivery-file-select')).toHaveCount(2)
  await openCommissionInbox(creatorPage)
  await creatorPage.getByTestId('inbox-filter-accepted').click()
  await creatorPage.getByTestId(`proof-gallery-create-${briefId}`).click()

  const artworkChoices = creatorPage.getByTestId(/^gallery-item-/)
  await expect(artworkChoices).toHaveCount(2)
  artworkIds = []
  for (const choice of await artworkChoices.all()) {
    artworkIds.push((await choice.getAttribute('data-testid')).slice('gallery-item-'.length))
    await choice.check()
  }
  await creatorPage.getByTestId('proof-gallery-save').click()
  const shareLink = creatorPage.getByTestId('proof-gallery-share-link')
  await expect(shareLink).toBeVisible()
  shareUrl = await shareLink.inputValue()
  assert.match(shareUrl, /#\/proof-gallery\/[^?]+$/)
  assert.equal(shareUrl.includes('editorKey'), false)
  record('创作者已发布校稿画廊并取得客户分享链接')

  await openCommissionInbox(creatorPage)
  await creatorPage.getByTestId('inbox-filter-accepted').click()
  const feedback = creatorPage.getByTestId(`proof-feedback-summary-${briefId}`)
  await expect(feedback).toBeVisible()

  const clientPage = await clientContext.newPage()
  observePage(clientPage, '客户')
  await clientPage.goto(shareUrl)
  await clientPage.getByLabel(/语言|Language|言語/).selectOption('zh-CN')
  await expectGalleryImagesLoaded(clientPage, artworkIds, '首次打开')
  await captureScreenshot(clientPage, '01-客户查看图片.png')
  record('独立客户会话已打开分享链接，两张图片实际加载且 SHA-256 与原始文件一致')
  assert.deepEqual(await clientPage.evaluate(() => JSON.parse(localStorage.getItem('momo-commission-briefs-v1') || '[]')), [])
  assert.equal(await clientPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false)

  const [firstId, secondId] = artworkIds
  await clientPage.getByTestId(`proof-status-${firstId}-liked`).click()
  await clientPage.getByTestId(`proof-status-${secondId}-changes-requested`).click()
  await expect(feedback.getByTestId(`proof-feedback-status-${firstId}`)).toContainText('喜欢', { timeout: 15_000 })
  await expect(feedback.getByTestId(`proof-feedback-status-${secondId}`)).toContainText('需修改', { timeout: 15_000 })

  await clientPage.getByTestId(`proof-status-${firstId}-selected`).click()
  await expect(feedback.getByTestId(`proof-feedback-status-${firstId}`)).toContainText('最终选中', { timeout: 15_000 })
  await expect(feedback.locator('dl div').filter({ hasText: '最终选中' }).locator('dd')).toHaveText('1')
  await captureScreenshot(clientPage, '02-客户反馈状态.png')
  record('客户已提交喜欢、需修改和最终选中三类校稿反馈')
  await clientPage.reload()
  await expectGalleryImagesLoaded(clientPage, artworkIds, '客户刷新')
  await expect(clientPage.getByTestId(`proof-status-${firstId}-selected`)).toHaveAttribute('aria-pressed', 'true')
  await expect(clientPage.getByTestId(`proof-status-${secondId}-changes-requested`)).toHaveAttribute('aria-pressed', 'true')
  refreshVerified = true
  await captureScreenshot(clientPage, '03-客户刷新恢复.png')
  record('客户页面刷新后，图片内容和反馈状态均已恢复')

  const creatorInboxUrl = creatorPage.url()
  await creatorPage.goto('about:blank')
  record('创作者暂离工作台，开始停止并重启 API')
  const previousApiPid = apiProcess.pid
  await stopProcess(apiProcess)
  apiProcess = startApi()
  assert.notEqual(apiProcess.pid, previousApiPid, 'API 已通过新的服务进程启动')
  await waitFor(`${apiUrl}/health`, apiProcess)

  await clientPage.reload()
  await expectGalleryImagesLoaded(clientPage, artworkIds, 'API 重启')
  await expect(clientPage.getByTestId(`proof-status-${firstId}-selected`)).toHaveAttribute('aria-pressed', 'true')
  await expect(clientPage.getByTestId(`proof-status-${secondId}-changes-requested`)).toHaveAttribute('aria-pressed', 'true')
  restartVerified = true
  await captureScreenshot(clientPage, '04-API重启后恢复.png')
  record('API 停止并重启后，客户图片内容和反馈状态均已恢复')

  await creatorPage.goto(creatorInboxUrl)
  await creatorPage.reload()
  await creatorPage.getByTestId('inbox-filter-accepted').click()
  await expect(brief).toContainText(clientEmail)
  await expect(status).toHaveValue('accepted')
  await expect(stages.getByTestId('stage-name-0')).toHaveValue('客户校稿')
  await expect(stages.getByTestId('stage-progress-count')).toHaveText('已完成 1 / 1')
  await expect(feedback.getByTestId(`proof-feedback-status-${firstId}`)).toContainText('最终选中')
  await expect(feedback.getByTestId(`proof-feedback-status-${secondId}`)).toContainText('需修改')
  creatorSummaryVerified = true
  await captureScreenshot(creatorPage, '05-创作者汇总.png')
  record('创作者工作台已显示阶段进度和逐图反馈汇总')
  assert.deepEqual(browserErrors, { consoleErrors: [], pageErrors: [], http5xx: [] }, '浏览器控制台错误、页面异常和 HTTP 5xx 均为零')
  record(`已检查 ${networkResponses.length} 个 HTTP 响应，浏览器控制台错误、页面异常和 HTTP 5xx 均为零`)
  passed = true
} catch (error) {
  failure = error
  record(`校稿画廊冒烟失败：${error.message}`)
} finally {
  const browserCleanup = await Promise.allSettled([browser?.close()])
  const serviceCleanup = await Promise.allSettled([stopProcess(appProcess), stopProcess(apiProcess)])
  for (const result of [...browserCleanup, ...serviceCleanup]) {
    if (result.status === 'rejected') {
      failure ||= result.reason
      record(`运行资源清理失败：${result.reason.message}`)
    }
  }
  try {
    await rm(runtimeDirectory, { recursive: true, force: true })
    runtimeRemoved = true
    record('隔离 API 数据目录已删除')
    assert.deepEqual(browserErrors, { consoleErrors: [], pageErrors: [], http5xx: [] }, '完整浏览器会话的控制台错误、页面异常和 HTTP 5xx 均为零')
  } catch (error) {
    failure ||= error
    record(`结束核对失败：${error.message}`)
  }
  passed = passed && !failure
  const finishedAt = new Date().toISOString()
  const report = {
    result: passed ? '通过' : '失败',
    startedAt: runStartedAt,
    finishedAt,
    isolatedData: {
      temporaryApiFile: true,
      dataFile,
      separateCreatorAndClientContexts: true,
      removedAfterRun: runtimeRemoved,
    },
    checks: {
      commissionCreated: Boolean(briefId),
      galleryPublished: Boolean(shareUrl),
      galleryImagesLoaded: imageContentChecks.length > 0,
      galleryImageContentMatched: imageContentChecks.length === 3,
      refreshRestored: refreshVerified,
      apiRestartRestored: restartVerified,
      creatorSummarySynced: creatorSummaryVerified,
      zeroConsoleErrors: browserErrors.consoleErrors.length === 0,
      zeroPageErrors: browserErrors.pageErrors.length === 0,
      zeroHttp5xx: browserErrors.http5xx.length === 0,
    },
    artworkSources,
    imageContentChecks,
    browserErrors,
    httpResponseCount: networkResponses.length,
    serviceRuns,
    shareRoute: redactedShareRoute(shareUrl),
    screenshots,
    failure: failure ? { name: failure.name, message: failure.message } : null,
  }
  await writeFile(join(evidenceDirectory, '核对结果.json'), `${JSON.stringify(report, null, 2)}\n`)
  await writeFile(join(evidenceDirectory, '核对结果.md'), `# 委托校稿画廊浏览器核对\n\n- 结果为${report.result}。\n- 本次使用临时 API 数据文件和独立的创作者、客户浏览器上下文，隔离数据清理结果为${runtimeRemoved ? '已删除' : '清理失败'}。\n- 本次核对真实创建委托、上传两张作品、客户打开图片及原始内容 SHA-256、喜欢与需修改及最终选中、刷新恢复、API 停止后重启恢复、创作者汇总同步，逐项结果见核对结果.json。\n- 浏览器控制台错误共 ${browserErrors.consoleErrors.length} 条，页面异常共 ${browserErrors.pageErrors.length} 条，HTTP 5xx 共 ${browserErrors.http5xx.length} 条。\n- 客户分享路由为 ${report.shareRoute || '尚未生成'}。\n- 已保存浏览器截图共 ${screenshots.length} 张，文件为 ${screenshots.join('、') || '尚未生成'}。\n- 原始服务日志保存在 api.log 和 vite.log，浏览器响应保存在浏览器网络.log，流程日志保存在校稿流程.log。\n${failure ? `- 失败原因为 ${failure.message}\n` : ''}`)
  await writeFile(join(evidenceDirectory, 'api.log'), serviceLogs.api.join(''))
  await writeFile(join(evidenceDirectory, 'vite.log'), serviceLogs.vite.join(''))
  await writeFile(join(evidenceDirectory, '浏览器网络.log'), `${networkResponses.map(response => JSON.stringify(response)).join('\n')}\n`)
  await writeFile(join(evidenceDirectory, '校稿流程.log'), `${events.join('\n')}\n`)
  console.log(`校稿证据已保存：${evidenceDirectory}`)
}

if (failure) throw failure
console.log('校稿画廊冒烟通过，真实委托、双图内容、独立客户反馈、刷新及 API 重启恢复均已验证，浏览器控制台错误、页面异常和 HTTP 5xx 均为零。')
