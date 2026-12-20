import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

if (process.argv.some((argument) => argument === '--help' || argument === '-h')) {
  console.log([
    '图像落点批注真实浏览器冒烟检查',
    '用法：npm run smoke:image-feedback',
    '此检查会启动应用和 Chromium，验证客户批注、创作者回复与处理、版本归属、视口缩放及重启后的数据持久化。',
    '截图、页面状态与日志默认保存在临时目录，可用 IMAGE_FEEDBACK_EVIDENCE_DIR 指定目录。',
    '可用 IMAGE_FEEDBACK_PORT 更换默认端口 4191，CHROMIUM_PATH 指定已有的 Chromium。',
  ].join('\n'))
  process.exit(0)
}

const root = fileURLToPath(new URL('../', import.meta.url))
const viteCli = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url))
const port = Number(process.env.IMAGE_FEEDBACK_PORT || 4191)
const origin = `http://127.0.0.1:${port}`
const appUrl = `${origin}/momos-atelier/`
const clientName = 'Positioned Feedback Smoke Client'
const comment = '请把高光稍微移到花朵左侧。'
const secondComment = '请柔化边缘附近的阴影。'
const clickPoint = { x: 0.36, y: 0.43 }
const secondPoint = { x: 0.68, y: 0.65 }
const firstArtwork = await readFile(fileURLToPath(new URL('../public/artwork-positioned-feedback-v1.svg', import.meta.url)))
const secondArtwork = await readFile(fileURLToPath(new URL('../public/artwork-positioned-feedback-v2.svg', import.meta.url)))
const evidenceDir = process.env.IMAGE_FEEDBACK_EVIDENCE_DIR
  ? resolve(process.env.IMAGE_FEEDBACK_EVIDENCE_DIR)
  : await mkdtemp(join(tmpdir(), 'momos-image-feedback-'))
await mkdir(evidenceDir, { recursive: true })
const serverRuns = []
const browserLog = []
const result = {
  passed: false,
  sha: process.env.GITHUB_SHA || null,
  startedAt: new Date().toISOString(),
  appUrl,
  screenshots: [],
  states: [],
  browserErrors: [],
  httpErrors: [],
  requestFailures: [],
}
console.log(`图片反馈证据目录：${evidenceDir}`)

function startApp() {
  const server = spawn(process.execPath, [
    viteCli,
    '--host', '127.0.0.1',
    '--port', String(port),
    '--strictPort',
  ], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  let startupError
  server.once('error', (error) => { startupError = error })
  server.stdout.setEncoding('utf8').on('data', (chunk) => { output += chunk })
  server.stderr.setEncoding('utf8').on('data', (chunk) => { output += chunk })
  const app = { server, getOutput: () => output, getStartupError: () => startupError }
  serverRuns.push(app)
  return app
}

async function waitForApp(server, getOutput, getStartupError) {
  const deadline = Date.now() + 240_000
  while (Date.now() < deadline) {
    if (getStartupError()) throw new Error(`Unable to start Vite from ${viteCli}: ${getStartupError().message}`)
    if (server.exitCode !== null || server.signalCode !== null) throw new Error(`Vite stopped before starting.\n${getOutput()}`)
    try {
      const response = await fetch(appUrl, { signal: AbortSignal.timeout(2_000) })
      if (response.ok) return
    } catch {
      // Vite is still starting.
    }
    await delay(250)
  }
  throw new Error(`Vite did not start at ${appUrl}.\n${getOutput()}`)
}

async function stopApp(server) {
  if (!server || server.exitCode !== null || server.signalCode !== null) return
  const exited = new Promise((resolve) => server.once('exit', resolve))
  server.kill('SIGTERM')
  await Promise.race([
    exited,
    delay(5_000),
  ])
  if (server.exitCode === null && server.signalCode === null) {
    server.kill('SIGKILL')
    await exited
  }
}

function observeContext(context) {
  context.on('page', (page) => {
    page.on('pageerror', (error) => {
      const entry = { url: page.url(), message: error.stack || error.message }
      result.browserErrors.push(entry)
      browserLog.push(`[pageerror] ${JSON.stringify(entry)}`)
    })
    page.on('console', (message) => {
      browserLog.push(`[${message.type()}] ${page.url()} ${message.text()}`)
      if (message.type() === 'error') result.browserErrors.push({ url: page.url(), message: message.text() })
    })
    page.on('response', (response) => {
      if (response.status() >= 500) {
        const entry = { url: response.url(), status: response.status() }
        result.httpErrors.push(entry)
        browserLog.push(`[http error] ${JSON.stringify(entry)}`)
      }
    })
    page.on('requestfailed', (request) => {
      const entry = { url: request.url(), error: request.failure()?.errorText }
      result.requestFailures.push(entry)
      browserLog.push(`[request failed] ${JSON.stringify(entry)}`)
    })
  })
}

async function captureState(name, page, board) {
  const screenshot = `${name}.png`
  await board.screenshot({ path: join(evidenceDir, screenshot) })
  result.screenshots.push(screenshot)
  result.states.push({
    name,
    url: page.url(),
    viewport: page.viewportSize(),
    versionId: await board.getByTestId('revision-version-select').inputValue(),
    pins: await board.getByTestId('revision-pin').count(),
    text: await board.innerText(),
  })
}

async function selectEnglish(page) {
  await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
}

async function capturePinPosition(board) {
  const image = board.getByTestId('revision-artwork-image')
  const pin = board.getByTestId('revision-pin').first()
  return image.evaluate((imageElement, pinElement) => {
    const imageRect = imageElement.getBoundingClientRect()
    const pinRect = pinElement.getBoundingClientRect()
    return {
      x: (pinRect.left + pinRect.width / 2 - imageRect.left) / imageRect.width,
      y: (pinRect.top + pinRect.height / 2 - imageRect.top) / imageRect.height,
    }
  }, await pin.elementHandle())
}

function findStoredRequest(storage, requestText) {
  const candidates = []
  const visit = (value) => {
    if (!value || typeof value !== 'object') return
    if (Array.isArray(value)) {
      value.forEach(visit)
      return
    }
    const x = typeof value.x === 'number' ? value.x : value.position?.x
    const y = typeof value.y === 'number' ? value.y : value.position?.y
    if (value.versionId && Number.isFinite(x) && Number.isFinite(y) && JSON.stringify(value).includes(requestText)) {
      candidates.push({ ...value, x, y })
    }
    Object.values(value).forEach(visit)
  }

  for (const serialized of Object.values(storage)) {
    try { visit(JSON.parse(serialized)) } catch { /* Ignore non-JSON local storage values. */ }
  }
  return candidates.find((candidate) => candidate.versionId)
}

function assertNear(actual, expected, label) {
  assert.ok(Math.abs(actual - expected) <= 0.025, `${label}: expected ${expected}, got ${actual}`)
}

let browser
let serverProcess
let context

try {
  const app = startApp()
  serverProcess = app.server
  await waitForApp(app.server, app.getOutput, app.getStartupError)

  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  })
  context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  observeContext(context)
  const page = await context.newPage()

  await page.goto(`${appUrl}#/commission`)
  await selectEnglish(page)
  await page.locator('input[name="artworkType"][value="character"]').check()
  await page.getByTestId('commission-size').selectOption('medium')
  await page.getByTestId('commission-usage').selectOption('personal')
  await page.getByTestId('commission-deadline').selectOption('standard')
  await page.getByTestId('commission-name').fill(clientName)
  await page.getByTestId('commission-email').fill('revision-pin-smoke@example.test')
  await page.getByTestId('commission-idea').fill('安静花园里的一朵花，带有一处柔和的高光。')
  await page.getByTestId('submit-commission').click()
  await expect(page.getByRole('status')).toContainText('Saved to the studio inbox')

  await page.getByRole('link', { name: /Artist workspace/ }).click()
  await page.waitForURL(/#\/commission-inbox$/)
  await selectEnglish(page)
  const brief = page.getByTestId('commission-inbox-item').filter({ hasText: clientName })
  await expect(brief).toBeVisible()
  await brief.getByTestId('quote-title').fill('Garden character illustration')
  await brief.getByTestId('quote-scope').fill('One character illustration with a flower garden.')
  await brief.getByTestId('quote-estimate').fill('300')
  await brief.getByTestId('quote-currency').fill('USD')
  await brief.getByTestId('quote-deadline').fill('2027-04-30')
  await brief.getByTestId('quote-revisions').fill('2')
  await brief.getByTestId('quote-send').click()
  const projectShareLink = await brief.getByTestId('share-link').inputValue()

  const artistBoard = brief.getByTestId('revision-pin-board')
  const versionUpload = artistBoard.getByTestId('revision-version-upload')
  await versionUpload.setInputFiles({ name: 'cloud-garden-v1.svg', mimeType: 'image/svg+xml', buffer: firstArtwork })
  await expect(artistBoard.getByTestId('revision-artwork-image')).toBeVisible()
  await versionUpload.setInputFiles({ name: 'cloud-garden-v2.svg', mimeType: 'image/svg+xml', buffer: secondArtwork })
  const artistVersionSelect = artistBoard.getByTestId('revision-version-select')
  await expect(artistVersionSelect.locator('option')).toHaveCount(2)
  const versionIds = await artistVersionSelect.locator('option').evaluateAll((options) => options.map((option) => option.value).filter(Boolean))
  assert.equal(versionIds.length, 2, 'The project should have two uploaded artwork versions.')
  const [versionOneId, versionTwoId] = versionIds
  await artistVersionSelect.selectOption(versionTwoId)

  await brief.getByTestId(/^delivery-editor-/).click()
  await page.waitForURL(/#\/delivery-editor\/[^/?]+$/)
  const deliveryEditor = page.getByTestId('delivery-editor')
  await deliveryEditor.getByTestId('delivery-load-example').click()
  await expect(deliveryEditor.getByTestId('delivery-file-title')).toHaveValue('momo-cloud-garden.svg')
  const unpublishedDeliveryUrl = new URL(page.url())
  assert.match(unpublishedDeliveryUrl.hash, /^#\/delivery-editor\/[^/?#]+$/)
  unpublishedDeliveryUrl.hash = unpublishedDeliveryUrl.hash.replace(/^#\/delivery-editor\//, '#/delivery/')
  const unpublishedClientPage = await context.newPage()
  await unpublishedClientPage.goto(unpublishedDeliveryUrl.href)
  await selectEnglish(unpublishedClientPage)
  await expect(unpublishedClientPage.getByText('This gallery is not available')).toBeVisible()
  await expect(unpublishedClientPage.getByTestId('revision-pin-board')).toHaveCount(0)
  await unpublishedClientPage.close()
  await deliveryEditor.getByTestId('delivery-file-final').check()
  await deliveryEditor.getByTestId('delivery-publish').click()
  await expect(deliveryEditor.getByRole('status')).toContainText(/saved in this browser|published/i)
  const deliveryShareLink = await deliveryEditor.getByTestId('delivery-share-link').inputValue()

  const clientPage = await context.newPage()
  await clientPage.goto(deliveryShareLink)
  await selectEnglish(clientPage)
  const clientGallery = clientPage.getByTestId('delivery-gallery')
  await expect(clientGallery.getByTestId('delivery-read-only')).toBeVisible()
  await expect(clientGallery.getByTestId('client-revision-review')).toHaveCount(0)
  await expect(clientGallery.getByTestId('delivery-feedback')).toHaveCount(0)

  await clientPage.goto(projectShareLink)
  await selectEnglish(clientPage)
  const clientReview = clientPage.getByTestId('client-revision-history')
  await expect(clientReview).toBeVisible()
  const clientBoard = clientReview.getByTestId('revision-pin-board')
  const clientImage = clientBoard.getByTestId('revision-artwork-image')
  await expect(clientImage).toBeVisible()
  await clientImage.evaluate((image) => image.decode())
  const clientVersionSelect = clientBoard.getByTestId('revision-version-select')
  await clientVersionSelect.selectOption(versionOneId)
  await expect(clientBoard.getByTestId('revision-pin')).toHaveCount(0)
  await captureState('01-before-feedback', clientPage, clientBoard)
  const imageBox = await clientImage.boundingBox()
  await clientImage.click({ position: { x: imageBox.width * clickPoint.x, y: imageBox.height * clickPoint.y } })
  await clientBoard.getByTestId('revision-comment-input').fill(comment)
  await clientBoard.getByTestId('revision-comment-submit').click()
  const clientThread = clientBoard.getByTestId('revision-thread').filter({ hasText: comment })
  await expect(clientThread).toBeVisible()
  await expect(clientThread).toContainText(clientName)
  await expect(clientBoard.getByTestId('revision-open-count')).toContainText('1')
  await expect(clientBoard.getByTestId('revision-open-count')).toHaveAttribute('aria-live', 'polite')

  await clientVersionSelect.selectOption(versionTwoId)
  await expect(clientBoard.getByTestId('revision-pin')).toHaveCount(0)
  await clientImage.evaluate((image) => image.decode())
  const secondImageBox = await clientImage.boundingBox()
  await clientImage.click({ position: { x: secondImageBox.width * secondPoint.x, y: secondImageBox.height * secondPoint.y } })
  await clientBoard.getByTestId('revision-comment-input').fill(secondComment)
  await clientBoard.getByTestId('revision-comment-submit').click()
  const secondClientThread = clientBoard.getByTestId('revision-thread').filter({ hasText: secondComment })
  await expect(secondClientThread).toContainText(secondComment)
  await expect(clientBoard.getByTestId('revision-open-count')).toContainText('2')

  const listItems = clientBoard.getByTestId('revision-list-item')
  await expect(listItems).toHaveCount(1)
  const secondItem = listItems.filter({ hasText: secondComment })
  await expect(secondItem).toHaveAttribute('aria-current', 'true')
  await expect(clientBoard.getByTestId('revision-pin').first()).toHaveAttribute('aria-pressed', 'true')
  await captureState('02-feedback-submitted', clientPage, clientBoard)

  await clientPage.goto('about:blank')
  await stopApp(serverProcess)
  const restartedApp = startApp()
  serverProcess = restartedApp.server
  await waitForApp(restartedApp.server, restartedApp.getOutput, restartedApp.getStartupError)
  await clientPage.goto(projectShareLink)
  await selectEnglish(clientPage)
  await expect(secondClientThread).toBeVisible()
  await expect(clientBoard.getByTestId('revision-pin')).toHaveCount(1)
  await clientVersionSelect.selectOption(versionOneId)
  await expect(clientBoard.getByTestId('revision-pin')).toHaveCount(1)
  await expect(clientThread).toContainText(comment)
  await clientVersionSelect.selectOption(versionTwoId)
  await expect(secondClientThread).toContainText(secondComment)
  const storage = await clientPage.evaluate(() => Object.fromEntries(
    Array.from({ length: localStorage.length }, (_, index) => {
      const key = localStorage.key(index)
      return [key, localStorage.getItem(key)]
    }),
  ))
  const storedRequest = findStoredRequest(storage, secondComment)
  assert.ok(storedRequest, 'Expected a stored revision request containing the client comment.')
  assert.equal(storedRequest.versionId, versionTwoId, 'The client request should remain associated with version 2.')
  assert.ok(storedRequest.x >= 0 && storedRequest.x <= 1, 'Stored x must be normalized.')
  assert.ok(storedRequest.y >= 0 && storedRequest.y <= 1, 'Stored y must be normalized.')
  assertNear(storedRequest.x, secondPoint.x, 'Stored normalized x')
  assertNear(storedRequest.y, secondPoint.y, 'Stored normalized y')
  result.feedback = { firstVersionId: versionOneId, secondVersionId: versionTwoId, storedRequest }
  await captureState('03-after-restart', clientPage, clientBoard)

  const desktopPosition = await capturePinPosition(clientBoard)
  assertNear(desktopPosition.x, storedRequest.x, 'Desktop pin x')
  assertNear(desktopPosition.y, storedRequest.y, 'Desktop pin y')
  await clientPage.setViewportSize({ width: 375, height: 812 })
  await expect(clientImage).toBeVisible()
  const mobilePosition = await capturePinPosition(clientBoard)
  assertNear(mobilePosition.x, storedRequest.x, 'Mobile pin x')
  assertNear(mobilePosition.y, storedRequest.y, 'Mobile pin y')
  await captureState('04-mobile-feedback', clientPage, clientBoard)
  await clientPage.evaluate(() => { document.documentElement.style.zoom = '125%' })
  const zoomedPosition = await capturePinPosition(clientBoard)
  assertNear(zoomedPosition.x, storedRequest.x, 'Zoomed pin x')
  assertNear(zoomedPosition.y, storedRequest.y, 'Zoomed pin y')
  result.positions = { desktop: desktopPosition, mobile: mobilePosition, zoomed: zoomedPosition }
  await clientPage.evaluate(() => { document.documentElement.style.zoom = '' })

  await clientPage.setViewportSize({ width: 1280, height: 900 })
  await page.goto(`${appUrl}#/commission-inbox`)
  await page.reload()
  await selectEnglish(page)
  await page.getByTestId('inbox-filter-new').click()
  const artistBrief = page.getByTestId('commission-inbox-item').filter({ hasText: clientName })
  const reviewBoard = artistBrief.getByTestId('revision-pin-board')
  await reviewBoard.getByTestId('revision-filter-open').click()
  const versionSelect = reviewBoard.getByTestId('revision-version-select')
  await expect(versionSelect).toBeVisible()
  await versionSelect.selectOption(versionOneId)
  await expect(reviewBoard.getByTestId('revision-pin')).toHaveCount(1)
  const artistFirstRequest = reviewBoard.getByTestId('revision-list-item').filter({ hasText: comment })
  await artistFirstRequest.click()
  const artistThread = reviewBoard.getByTestId('revision-thread').filter({ hasText: comment })
  await expect(artistThread).toBeVisible()
  await artistThread.getByTestId('revision-comment-input').fill('已调整花朵旁的高光。')
  await artistThread.getByTestId('revision-comment-submit').click()
  await expect(artistThread).toContainText('已调整花朵旁的高光。')
  const [printPage] = await Promise.all([
    context.waitForEvent('page'),
    reviewBoard.getByTestId('revision-print').click(),
  ])
  await expect(printPage.locator('body')).toContainText(comment)
  await printPage.close()
  await artistThread.getByTestId('revision-status-toggle').click()
  await expect(reviewBoard.getByTestId('revision-open-count')).toContainText('1')
  await expect(reviewBoard.getByTestId('revision-list-item')).toHaveCount(0)
  await reviewBoard.getByTestId('revision-filter-resolved').click()
  await expect(reviewBoard.getByTestId('revision-list-item')).toHaveCount(1)
  await expect(reviewBoard.getByTestId('revision-list-item')).toContainText(comment)
  await captureState('05-artist-resolved', page, reviewBoard)
  await reviewBoard.getByTestId('revision-filter-open').click()
  await expect(reviewBoard.getByTestId('revision-list-item')).toHaveCount(0)

  await versionSelect.selectOption(versionTwoId)
  await expect(reviewBoard.getByTestId('revision-pin')).toHaveCount(1)
  await expect(reviewBoard.getByTestId('revision-list-item')).toHaveCount(1)
  await expect(reviewBoard.getByTestId('revision-list-item')).toContainText(secondComment)

  await clientPage.reload()
  await selectEnglish(clientPage)
  await clientVersionSelect.selectOption(versionOneId)
  const resolvedThread = clientPage.getByTestId('revision-thread').filter({ hasText: comment })
  await expect(resolvedThread).toBeVisible()
  await expect(resolvedThread).toContainText(/resolved/i)
  await expect(resolvedThread).toContainText('已调整花朵旁的高光。')
  await expect(clientPage.getByTestId('revision-open-count')).toContainText('1')
  await captureState('06-client-resolved', clientPage, clientBoard)
  await clientVersionSelect.selectOption(versionTwoId)
  await expect(clientBoard.getByTestId('revision-thread')).toContainText(secondComment)

  await clientPage.goto(projectShareLink)
  await selectEnglish(clientPage)
  const portalBoard = clientPage.getByTestId('client-revision-history').getByTestId('revision-pin-board')
  await portalBoard.getByTestId('revision-version-select').selectOption(versionOneId)
  const portalThread = portalBoard.getByTestId('revision-thread').filter({ hasText: comment })
  await expect(portalThread).toContainText(/resolved/i)

  const unauthorizedContext = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  observeContext(unauthorizedContext)
  const unauthorizedPortalPage = await unauthorizedContext.newPage()
  await unauthorizedPortalPage.goto(projectShareLink)
  await selectEnglish(unauthorizedPortalPage)
  await expect(unauthorizedPortalPage.getByRole('heading', { name: 'Commission brief not found' })).toBeVisible()
  await expect(unauthorizedPortalPage.getByTestId('client-revision-history')).toHaveCount(0)
  await expect(unauthorizedPortalPage.getByTestId('revision-pin-board')).toHaveCount(0)
  await expect(unauthorizedPortalPage.getByText(comment, { exact: true })).toHaveCount(0)

  const unauthorizedDeliveryPage = await unauthorizedContext.newPage()
  await unauthorizedDeliveryPage.goto(deliveryShareLink)
  await selectEnglish(unauthorizedDeliveryPage)
  await expect(unauthorizedDeliveryPage.getByRole('heading', { name: 'This gallery is not available' })).toBeVisible()
  await expect(unauthorizedDeliveryPage.getByTestId('delivery-gallery')).toHaveCount(0)
  await expect(unauthorizedDeliveryPage.getByTestId('revision-pin-board')).toHaveCount(0)
  await expect(unauthorizedDeliveryPage.getByText(comment, { exact: true })).toHaveCount(0)
  await unauthorizedContext.close()

  const returningClientPage = await context.newPage()
  await returningClientPage.goto(projectShareLink)
  await selectEnglish(returningClientPage)
  const returningBoard = returningClientPage.getByTestId('revision-pin-board')
  const returningVersionSelect = returningBoard.getByTestId('revision-version-select')
  await returningVersionSelect.selectOption(versionOneId)
  await expect(returningBoard.getByTestId('revision-pin')).toHaveCount(1)
  await expect(returningBoard.getByTestId('revision-thread')).toContainText('已调整花朵旁的高光。')
  await returningVersionSelect.selectOption(versionTwoId)
  await expect(returningBoard.getByTestId('revision-pin')).toHaveCount(1)
  await expect(returningBoard.getByTestId('revision-thread')).toContainText(secondComment)

  assert.deepEqual(result.browserErrors, [], '浏览器不应出现 console.error 或 pageerror。')
  assert.deepEqual(result.httpErrors, [], '应用请求不应返回 HTTP 5xx。')
  result.passed = true
  console.log('图像落点批注冒烟检查通过：客户在两个作品版本留言，创作者回复并完成一条；版本隔离、桌面与手机定位、缩放和应用重启后的数据保持均通过。')
  console.log('浏览器检查通过：console.error=0，pageerror=0，HTTP 5xx=0。')
  await returningClientPage.close()
  await clientPage.close()
  await context.close()
} catch (error) {
  result.error = error.stack || error.message
  for (const [index, page] of (context?.pages() || []).entries()) {
    if (page.isClosed() || !page.url().startsWith(origin)) continue
    const screenshot = `failure-${index + 1}.png`
    try {
      await page.screenshot({ path: join(evidenceDir, screenshot), fullPage: true, timeout: 5_000 })
      result.screenshots.push(screenshot)
      result.states.push({ name: 'failure', url: page.url(), text: await page.locator('body').innerText({ timeout: 5_000 }) })
    } catch { /* 页面退出时仍保留原始异常和已捕获的日志。 */ }
  }
  throw error
} finally {
  await browser?.close()
  await stopApp(serverProcess)
  result.finishedAt = new Date().toISOString()
  await Promise.all([
    writeFile(join(evidenceDir, 'result.json'), `${JSON.stringify(result, null, 2)}\n`),
    writeFile(join(evidenceDir, 'browser.log'), `${browserLog.join('\n')}\n`),
    writeFile(join(evidenceDir, 'vite.log'), serverRuns.map((app, index) => `--- Vite ${index + 1} ---\n${app.getOutput()}`).join('\n')),
  ])
}
