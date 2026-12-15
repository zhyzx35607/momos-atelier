import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const clientName = '校稿冒烟客户'
const clientEmail = 'proof@example.test'
const artworkPaths = ['artwork-delivery-example.svg', 'artwork-palette-smoke.svg']
  .map(name => join(root, 'public', name))
const runStartedAt = new Date().toISOString()
const runId = runStartedAt.replace(/[:.]/g, '-')
const evidenceDirectory = join(root, 'docs/verification/client-proof-gallery', runId)
await mkdir(evidenceDirectory, { recursive: true })
const events = []
const serviceLogs = { api: [], vite: [] }

function record(message) {
  const line = `${new Date().toISOString()} ${message}`
  events.push(line)
  console.log(`[校稿证据] ${message}`)
}

function captureProcessOutput(child, label) {
  for (const [streamName, stream] of [['stdout', child.stdout], ['stderr', child.stderr]]) {
    stream.on('data', chunk => {
      const text = chunk.toString()
      serviceLogs[label].push(`[${streamName}] ${text}`)
      process[streamName].write(text)
    })
  }
  child.on('error', error => record(`${label} 进程错误：${error.message}`))
  return child
}

function redactedShareRoute(shareUrl) {
  return shareUrl ? shareUrl.replace(/(#\/proof-gallery\/)[^?]+/, '$1<隔离令牌>') : null
}

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：npm run smoke:client-proof-gallery\n启动临时共享 API 和真实应用，验证委托创建、附件上传、客户选稿及创作者反馈汇总。')
  process.exit(0)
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

async function expectGalleryImagesLoaded(page, artworkIds) {
  for (const id of artworkIds) {
    const image = page.getByTestId(`proof-image-${id}`)
    await expect(image).toBeVisible()
    await expect.poll(() => image.evaluate(element => element.complete && element.naturalWidth > 0)).toBe(true)
  }
}

async function stopProcess(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  const exited = new Promise(resolve => child.once('exit', resolve))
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
const appPort = await unusedPort()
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
let passed = false
let failure = null

try {
  record(`启动隔离 API 和 Vite；证据目录：${evidenceDirectory}`)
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
  await clientPage.goto(shareUrl)
  await clientPage.getByLabel(/语言|Language|言語/).selectOption('zh-CN')
  await expectGalleryImagesLoaded(clientPage, artworkIds)
  await clientPage.screenshot({ path: join(evidenceDirectory, '01-客户查看图片.png'), fullPage: true })
  record('独立客户会话已打开分享链接并确认两张图片实际加载')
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
  await clientPage.screenshot({ path: join(evidenceDirectory, '02-客户反馈状态.png'), fullPage: true })
  record('客户已提交喜欢、需修改和最终选中三类校稿反馈')
  await clientPage.reload()
  await expect(clientPage.getByTestId(`proof-status-${firstId}-selected`)).toHaveAttribute('aria-pressed', 'true')
  await expect(clientPage.getByTestId(`proof-status-${secondId}-changes-requested`)).toHaveAttribute('aria-pressed', 'true')
  refreshVerified = true
  await clientPage.screenshot({ path: join(evidenceDirectory, '03-客户刷新恢复.png'), fullPage: true })
  record('客户页面刷新后，图片和反馈状态均已恢复')

  await stopProcess(apiProcess)
  apiProcess = startApi()
  await waitFor(`${apiUrl}/health`, apiProcess)

  await clientPage.reload()
  await expectGalleryImagesLoaded(clientPage, artworkIds)
  await expect(clientPage.getByTestId(`proof-status-${firstId}-selected`)).toHaveAttribute('aria-pressed', 'true')
  await expect(clientPage.getByTestId(`proof-status-${secondId}-changes-requested`)).toHaveAttribute('aria-pressed', 'true')
  restartVerified = true
  await clientPage.screenshot({ path: join(evidenceDirectory, '04-API重启后恢复.png'), fullPage: true })
  record('API 停止并重启后，客户图片和反馈状态均已恢复')

  await creatorPage.reload()
  await creatorPage.getByTestId('inbox-filter-accepted').click()
  await expect(brief).toContainText(clientEmail)
  await expect(status).toHaveValue('accepted')
  await expect(stages.getByTestId('stage-name-0')).toHaveValue('客户校稿')
  await expect(stages.getByTestId('stage-progress-count')).toHaveText('已完成 1 / 1')
  await expect(feedback.getByTestId(`proof-feedback-status-${firstId}`)).toContainText('最终选中')
  await expect(feedback.getByTestId(`proof-feedback-status-${secondId}`)).toContainText('需修改')
  await creatorPage.screenshot({ path: join(evidenceDirectory, '05-创作者汇总.png'), fullPage: true })
  record('创作者工作台已显示阶段进度和逐图反馈汇总')
  passed = true
  console.log('校稿画廊冒烟通过：真实创建委托并上传两张作品，独立客户会话完成喜欢、需修改和最终选中，刷新及 API 重启后客户图片与反馈状态仍可读取，创作者汇总保持同步。')
} catch (error) {
  failure = error
  record(`校稿画廊冒烟失败：${error.message}`)
  throw error
} finally {
  await browser?.close()
  await stopProcess(appProcess)
  await stopProcess(apiProcess)
  const finishedAt = new Date().toISOString()
  const report = {
    result: passed ? '通过' : '失败',
    startedAt: runStartedAt,
    finishedAt,
    isolatedData: {
      temporaryApiFile: true,
      separateCreatorAndClientContexts: true,
      removedAfterRun: true,
    },
    checks: {
      commissionCreated: Boolean(briefId),
      galleryPublished: Boolean(shareUrl),
      galleryImagesLoaded: artworkIds.length === 2,
      refreshRestored: refreshVerified,
      apiRestartRestored: restartVerified,
      creatorSummarySynced: passed,
    },
    shareRoute: redactedShareRoute(shareUrl),
    screenshots: [
      '01-客户查看图片.png',
      '02-客户反馈状态.png',
      '03-客户刷新恢复.png',
      '04-API重启后恢复.png',
      '05-创作者汇总.png',
    ],
    failure: failure ? { name: failure.name, message: failure.message } : null,
  }
  await writeFile(join(evidenceDirectory, '核对结果.json'), `${JSON.stringify(report, null, 2)}\n`)
  await writeFile(join(evidenceDirectory, '核对结果.md'), `# 委托校稿画廊浏览器核对\n\n- 结果：${report.result}\n- 隔离数据：临时 API 数据文件，创作者和客户使用独立浏览器上下文；流程结束后删除临时数据。\n- 覆盖：真实创建委托、上传两张作品、客户打开并查看图片、喜欢/需修改/最终选中、刷新恢复、API 停止后重启恢复、创作者汇总同步。\n- 客户分享路由：${report.shareRoute || '未生成'}\n- 浏览器截图：${report.screenshots.join('、')}\n- 原始服务日志：api.log、vite.log；流程日志：校稿流程.log\n`)
  await writeFile(join(evidenceDirectory, '校稿流程.log'), `${events.join('\n')}\n\n--- api.log ---\n${serviceLogs.api.join('')}\n--- vite.log ---\n${serviceLogs.vite.join('')}`)
  await rm(runtimeDirectory, { recursive: true, force: true })
  console.log(`校稿证据已保存：${evidenceDirectory}`)
}
