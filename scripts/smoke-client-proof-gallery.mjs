import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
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

async function waitForViteDependencies(baseUrl, child) {
  const appBase = new URL(baseUrl)
  const appPath = appBase.pathname.endsWith('/') ? appBase.pathname.slice(0, -1) : appBase.pathname
  const entryUrls = ['src/main.js', 'src/App.vue', 'src/router/index.js']
    .map(path => `${baseUrl}${path}`)
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`应用服务提前退出：${child.exitCode ?? child.signalCode}`)
    }
    try {
      const sourceResponses = await Promise.all(entryUrls.map(url => fetch(url)))
      if (sourceResponses.every(response => response.ok)) {
        const source = (await Promise.all(sourceResponses.map(response => response.text()))).join('\n')
        const dependencyUrls = [...new Set(source.match(/\/node_modules\/\.vite\/deps\/[^"'\s]+?\.js\?v=[^"'\s]+/g) || [])]
          .map(path => new URL(`${appPath}${path}`, appBase.origin).toString())
        const dependencyResponses = await Promise.all(dependencyUrls.map(url => fetch(url)))
        if (dependencyResponses.every(response => response.ok)) return
      }
    } catch { /* Vite 优化依赖尚未就绪。 */ }
    await delay(200)
  }
  throw new Error(`应用依赖启动超时：${baseUrl}`)
}

async function openCommissionInbox(page) {
  await page.locator('a[href="#/commission-inbox"]').first().click()
  await page.waitForURL(/#\/commission-inbox$/)
  await expect(page.getByRole('heading', { name: '委托工作台' })).toBeVisible({ timeout: 15_000 })
}

async function expectClientGalleryLoaded(page, artworkIds) {
  const gallery = page.getByTestId('client-proof-gallery')
  const timeout = 30_000
  await expect(gallery).toBeVisible({ timeout })
  await expect(gallery.getByRole('heading', { level: 1 })).toContainText(clientName, { timeout })
  for (const id of artworkIds) {
    const image = page.getByTestId(`proof-image-${id}`)
    await expect(image).toBeVisible({ timeout })
    await expect.poll(() => image.evaluate(element => element.complete && element.naturalWidth > 0)).toBe(true)
  }
}

const browserErrors = []
function watchBrowserErrors(context, label) {
  context.on('page', page => {
    page.on('pageerror', error => browserErrors.push(`${label} pageerror: ${error.message}`))
    page.on('console', message => {
      if (message.type() === 'error' && !message.text().includes('Failed to load resource: the server responded with a status of 404')) {
        browserErrors.push(`${label} console.error: ${message.text()}`)
      }
    })
    page.on('response', response => {
      if (response.status() >= 500) browserErrors.push(`${label} HTTP ${response.status()}: ${response.url()}`)
    })
  })
}

let runtimeDirectory
let apiProcess
let appProcess
let browser

try {
  runtimeDirectory = await mkdtemp(join(tmpdir(), 'client-proof-gallery-smoke-'))
  const apiPort = await unusedPort()
  const appPort = await unusedPort()
  const apiUrl = `http://127.0.0.1:${apiPort}`
  const baseUrl = `http://127.0.0.1:${appPort}/momos-atelier/`
  apiProcess = spawn(process.execPath, [join(root, 'scripts/commission-approvals-api.mjs')], {
    cwd: root,
    env: {
      ...process.env,
      APPROVALS_API_HOST: '127.0.0.1',
      APPROVALS_API_PORT: String(apiPort),
      APPROVALS_DATA_FILE: join(runtimeDirectory, 'records.json'),
      APPROVALS_CORS_ORIGIN: new URL(baseUrl).origin,
    },
    stdio: 'inherit',
  })
  appProcess = spawn(process.execPath, [
    join(root, 'node_modules/vite/bin/vite.js'),
    '--host', '127.0.0.1', '--port', String(appPort), '--strictPort', '--bypass-lock',
  ], {
    cwd: root,
    env: { ...process.env, VITE_COMMISSION_APPROVALS_API_URL: apiUrl },
    stdio: 'inherit',
  })
  await Promise.all([waitFor(`${apiUrl}/health`, apiProcess), waitFor(baseUrl, appProcess)])
  await waitForViteDependencies(baseUrl, appProcess)
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  })
  const creatorContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const clientContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
  watchBrowserErrors(creatorContext, '创作者')
  watchBrowserErrors(clientContext, '客户')
  const creatorPage = await creatorContext.newPage()
  await creatorPage.emulateMedia({ reducedMotion: 'reduce' })
  await creatorPage.goto(`${baseUrl}#/commission`)
  await creatorPage.getByLabel(/语言|Language|言語/).selectOption('zh-CN')
  await creatorPage.getByTestId('commission-name').fill(clientName)
  await creatorPage.getByTestId('commission-email').fill(clientEmail)
  await creatorPage.getByTestId('commission-idea').fill('绘制两张云端花园候选插画，请客户逐张校稿并选定最终作品。')
  await creatorPage.getByTestId('submit-commission').click()
  await expect(creatorPage.getByRole('status')).toContainText('已保存')

  await openCommissionInbox(creatorPage)
  const brief = creatorPage.getByTestId('commission-inbox-item').filter({ hasText: clientName })
  await expect(brief).toContainText(clientEmail)
  const editorLink = brief.locator('[data-testid^="delivery-editor-"]')
  const briefId = (await editorLink.getAttribute('data-testid')).slice('delivery-editor-'.length)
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

  await editorLink.click()
  await creatorPage.getByTestId('delivery-upload-input').setInputFiles(artworkPaths)
  await expect(creatorPage.getByTestId('delivery-file-select')).toHaveCount(2)
  await openCommissionInbox(creatorPage)
  await creatorPage.getByTestId('inbox-filter-accepted').click()
  await creatorPage.getByTestId(`proof-gallery-create-${briefId}`).click()

  const artworkChoices = creatorPage.getByTestId(/^gallery-item-/)
  await expect(artworkChoices).toHaveCount(2)
  const artworkIds = []
  for (const choice of await artworkChoices.all()) {
    artworkIds.push((await choice.getAttribute('data-testid')).slice('gallery-item-'.length))
    await choice.check()
  }
  await creatorPage.getByTestId('proof-gallery-save').click()
  const shareLink = creatorPage.getByTestId('proof-gallery-share-link')
  await expect(shareLink).toBeVisible()
  const shareUrl = await shareLink.inputValue()
  assert.match(shareUrl, /#\/proof-gallery\/[^?]+$/)
  assert.equal(shareUrl.includes('editorKey'), false)

  await openCommissionInbox(creatorPage)
  await creatorPage.getByTestId('inbox-filter-accepted').click()
  const feedback = creatorPage.getByTestId(`proof-feedback-summary-${briefId}`)
  await expect(feedback).toBeVisible()

  const clientPage = await clientContext.newPage()
  await clientPage.goto(shareUrl)
  await clientPage.getByLabel(/语言|Language|言語/).selectOption('zh-CN')
  await expectClientGalleryLoaded(clientPage, artworkIds)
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
  await clientPage.reload()
  await expectClientGalleryLoaded(clientPage, artworkIds)
  await expect(clientPage.getByTestId(`proof-status-${firstId}-selected`)).toHaveAttribute('aria-pressed', 'true')
  await expect(clientPage.getByTestId(`proof-status-${secondId}-changes-requested`)).toHaveAttribute('aria-pressed', 'true')

  await creatorPage.reload()
  await creatorPage.getByTestId('inbox-filter-accepted').click()
  await expect(brief).toContainText(clientEmail)
  await expect(status).toHaveValue('accepted')
  await expect(stages.getByTestId('stage-name-0')).toHaveValue('客户校稿')
  await expect(stages.getByTestId('stage-progress-count')).toHaveText('已完成 1 / 1')
  await expect(feedback.getByTestId(`proof-feedback-status-${firstId}`)).toContainText('最终选中')
  await expect(feedback.getByTestId(`proof-feedback-status-${secondId}`)).toContainText('需修改')
  await creatorContext.close()
  await clientContext.close()
  assert.deepEqual(browserErrors, [], '校稿流程出现浏览器错误或 HTTP 5xx')
  console.log('校稿画廊冒烟通过：真实创建委托并上传两张作品，独立客户会话完成喜欢、需修改和最终选中，创作者实时收到汇总，刷新后客户信息与委托阶段均保留。')
} catch (error) {
  if (browserErrors.length) console.error(browserErrors.join('\n'))
  throw error
} finally {
  await browser?.close().catch(error => {
    console.error(`浏览器清理失败：${error.message}`)
    process.exitCode = 1
  })
  for (const child of [appProcess, apiProcess]) {
    if (!child || child.exitCode !== null || child.signalCode !== null) continue
    const exited = new Promise(resolve => child.once('exit', resolve))
    child.kill('SIGTERM')
    await Promise.race([exited, delay(5_000, undefined, { ref: false })])
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL')
      await exited
    }
  }
  if (runtimeDirectory) await rm(runtimeDirectory, { recursive: true, force: true })
}
