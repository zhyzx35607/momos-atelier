import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const command = 'node scripts/smoke_commission_ci_recovery.mjs'
const clientName = 'CI Recovery Sample Client'
const clientEmail = 'ci-recovery@example.test'
const galleryTitle = 'CI recovery sample proofs'
const startedAt = Date.now()
const services = []
const secrets = new Set([clientEmail])
const results = {
  command,
  startedAt: new Date(startedAt).toISOString(),
  status: 'running',
  routes: ['#/commission', '#/commission-inbox', '#/delivery-editor/:project', '#/proof-gallery-editor/:project', '#/proof-gallery/:gallery'],
  checks: [],
  screenshots: [],
  diagnostics: { consoleErrors: [], pageErrors: [], http5xx: [] },
}
let runtimeDirectory
let evidenceDirectory
let browser
let cleanupPromise
let finalizationPromise
let interrupted = false

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(`${command}\nUses installed Chromium and temporary API/Vite services to verify commission proof browsing and recovery.\nSanitized screenshots and results remain under $TMPDIR (or the system temporary directory); runtime data is removed.`)
  process.exit(0)
}

function sanitize(value) {
  let sanitized = String(value)
  for (const secret of secrets) {
    if (secret) sanitized = sanitized.replaceAll(secret, '[redacted]')
  }
  return sanitized
    .replaceAll(root, '<workspace>/')
    .replace(/https?:\/\/[^\s"'<>]+/gi, '[redacted-url]')
    .replace(/#\/(?:proof-gallery|delivery|client-portal|intake)\/[^\s"'<>]+/g, '[redacted-route]')
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, '[redacted-email]')
    .replace(/((?:editorKey|editor-key|token)["'\s:=]+)[^\s"'<>},]+/gi, '$1[redacted]')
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

function startService(name, args, env) {
  const child = spawn(process.execPath, args, {
    cwd: root,
    env,
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const service = { name, child, output: '', error: null }
  services.push(service)
  child.once('error', error => { service.error = error })
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', chunk => { service.output = `${service.output}${chunk}`.slice(-12_000) })
  }
  return service
}

async function waitFor(url, service) {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    if (service.error) throw service.error
    if (service.child.exitCode !== null || service.child.signalCode !== null) {
      throw new Error(`${service.name} exited before becoming ready`)
    }
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(1000) })).ok) return
    } catch {}
    await delay(200)
  }
  throw new Error(`${service.name} startup timed out`)
}

function signalService(service, signal) {
  if (!service.child.pid) return
  try {
    if (process.platform === 'win32') service.child.kill(signal)
    else process.kill(-service.child.pid, signal)
  } catch (error) {
    if (error.code !== 'ESRCH') throw error
  }
}

async function stopService(service) {
  const { child } = service
  const running = child.exitCode === null && child.signalCode === null && !service.error
  const exited = running ? new Promise(resolve => child.once('exit', resolve)) : Promise.resolve()
  signalService(service, 'SIGTERM')
  if (running) {
    await Promise.race([exited, delay(3000, undefined, { ref: false })])
    if (child.exitCode === null && child.signalCode === null) {
      signalService(service, 'SIGKILL')
      await exited
    }
  }
}

function cleanup() {
  cleanupPromise ??= (async () => {
    const errors = []
    try { await browser?.close() } catch (error) { errors.push(sanitize(error.message)) }
    for (const service of services.toReversed()) {
      try { await stopService(service) } catch (error) { errors.push(sanitize(error.message)) }
    }
    try {
      if (runtimeDirectory) await rm(runtimeDirectory, { recursive: true, force: true })
    } catch (error) { errors.push(sanitize(error.message)) }
    results.cleanup = { passed: errors.length === 0, errors }
    if (errors.length) {
      results.status = 'failed'
      process.exitCode = 1
    }
  })()
  return cleanupPromise
}

function finalize() {
  finalizationPromise ??= (async () => {
    await cleanup()
    results.durationMs = Date.now() - startedAt
    if (results.status !== 'passed') {
      results.serviceLogs = services.map(service => ({ name: service.name, output: sanitize(service.output) }))
    }
    if (evidenceDirectory) {
      await writeFile(join(evidenceDirectory, 'results.json'), `${JSON.stringify(results, null, 2)}\n`, { mode: 0o600 })
      console.log(`Sanitized evidence: ${evidenceDirectory}`)
    }
  })()
  return finalizationPromise
}

for (const [signal, exitCode] of [['SIGINT', 130], ['SIGTERM', 143]]) {
  process.once(signal, () => {
    interrupted = true
    results.status = 'interrupted'
    void finalize().catch(error => console.error(sanitize(error.message))).finally(() => process.exit(exitCode))
  })
}

async function check(name, run) {
  const checkStartedAt = Date.now()
  const outcome = { name, status: 'running' }
  results.checks.push(outcome)
  try {
    await run()
    outcome.status = 'passed'
    console.log(`PASS ${name}`)
  } catch (error) {
    outcome.status = 'failed'
    throw error
  } finally {
    outcome.durationMs = Date.now() - checkStartedAt
  }
}

function observePage(page, role) {
  page.on('console', message => {
    if (message.type() === 'error') results.diagnostics.consoleErrors.push({ role, message: sanitize(message.text()) })
  })
  page.on('pageerror', error => results.diagnostics.pageErrors.push({ role, message: sanitize(error.message) }))
  page.on('response', response => {
    if (response.status() >= 500) {
      results.diagnostics.http5xx.push({ role, status: response.status(), resource: response.request().resourceType() })
    }
  })
}

async function screenshot(page, name, target = page) {
  await target.screenshot({
    path: join(evidenceDirectory, name),
    animations: 'disabled',
    ...(target === page ? { fullPage: true } : {}),
    mask: [
      page.locator('input[readonly], input[type="email"], a[href^="mailto:"], [role="alert"]'),
      page.getByText(clientEmail, { exact: true }),
    ],
  })
  results.screenshots.push(name)
}

async function openInbox(page) {
  await page.locator('a[href="#/commission-inbox"]').first().click()
  await page.waitForURL(/#\/commission-inbox$/)
  await expect(page.getByRole('heading', { name: '委托工作台' })).toBeVisible()
}

async function inspectProofImages(page, artworkIds) {
  const images = []
  for (const artworkId of artworkIds) {
    const image = page.getByTestId(`proof-image-${artworkId}`)
    await image.scrollIntoViewIfNeeded()
    await expect(image).toBeVisible()
    await expect.poll(() => image.evaluate(element => element.complete && element.naturalWidth > 0 && element.naturalHeight > 0)).toBe(true)
    images.push(await image.evaluate(element => ({ width: element.naturalWidth, height: element.naturalHeight })))
  }
  assert.deepEqual(images, [{ width: 640, height: 480 }, { width: 480, height: 640 }])
  return images
}

try {
  await mkdir(tmpdir(), { recursive: true })
  evidenceDirectory = await mkdtemp(join(tmpdir(), 'commission-ci-recovery-evidence-'))
  runtimeDirectory = await mkdtemp(join(tmpdir(), 'commission-ci-recovery-runtime-'))
  const executablePath = process.env.CHROMIUM_PATH || chromium.executablePath()
  await access(executablePath, constants.X_OK)
  const apiPort = await unusedPort()
  let appPort = await unusedPort()
  while (appPort === apiPort) appPort = await unusedPort()
  const apiUrl = `http://127.0.0.1:${apiPort}`
  const baseUrl = `http://127.0.0.1:${appPort}/momos-atelier/`
  const apiEnv = {
    ...process.env,
    APPROVALS_API_HOST: '127.0.0.1',
    APPROVALS_API_PORT: String(apiPort),
    APPROVALS_DATA_FILE: join(runtimeDirectory, 'records.json'),
    APPROVALS_CORS_ORIGIN: new URL(baseUrl).origin,
  }
  const startApi = () => startService('API', [join(root, 'scripts/commission-approvals-api.mjs')], apiEnv)
  let apiService = startApi()
  const appService = startService('Vite', ['--input-type=module', '--eval', `
    import { createServer } from 'vite'
    const server = await createServer({
      configLoader: 'native',
      cacheDir: process.env.COMMISSION_CI_CACHE_DIR,
      envDir: process.env.COMMISSION_CI_RUNTIME_DIR,
      clearScreen: false,
      server: { host: '127.0.0.1', port: Number(process.env.COMMISSION_CI_APP_PORT), strictPort: true },
    })
    await server.listen()
  `], {
    ...process.env,
    VITE_COMMISSION_APPROVALS_API_URL: apiUrl,
    COMMISSION_CI_CACHE_DIR: join(runtimeDirectory, 'vite-cache'),
    COMMISSION_CI_RUNTIME_DIR: runtimeDirectory,
    COMMISSION_CI_APP_PORT: String(appPort),
  })
  await check('Temporary API and real application are ready', async () => {
    await Promise.all([waitFor(`${apiUrl}/health`, apiService), waitFor(baseUrl, appService)])
  })

  const originalTmpdir = process.env.TMPDIR
  try {
    if (process.platform === 'linux') process.env.TMPDIR = '/tmp'
    browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] })
  } finally {
    if (originalTmpdir === undefined) delete process.env.TMPDIR
    else process.env.TMPDIR = originalTmpdir
  }
  results.browser = { name: 'chromium', version: browser.version(), installedBrowser: true }
  const creatorContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  const clientContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  creatorContext.setDefaultTimeout(15_000)
  clientContext.setDefaultTimeout(15_000)
  const creatorPage = await creatorContext.newPage()
  const clientPage = await clientContext.newPage()
  creatorPage.setDefaultNavigationTimeout(60_000)
  clientPage.setDefaultNavigationTimeout(60_000)
  observePage(creatorPage, 'creator')
  observePage(clientPage, 'client')
  let briefId
  let shareUrl
  const artworkIds = []
  const brief = creatorPage.getByTestId('commission-inbox-item').filter({ hasText: clientName })

  await check('Create a commission, accept it, and synchronize its stage', async () => {
    await creatorPage.goto(`${baseUrl}#/commission`)
    await creatorPage.getByLabel(/语言|Language|言語/).selectOption('zh-CN')
    await creatorPage.getByTestId('commission-name').fill(clientName)
    await creatorPage.getByTestId('commission-email').fill(clientEmail)
    await creatorPage.getByTestId('commission-idea').fill('Synthetic CI commission: review two sample garden illustrations and select a final proof.')
    await creatorPage.getByTestId('submit-commission').click()
    await expect(creatorPage.getByRole('status')).toContainText('已保存')
    await openInbox(creatorPage)
    await expect(brief).toContainText(clientEmail)
    briefId = (await brief.locator('[data-testid^="delivery-editor-"]').getAttribute('data-testid')).slice('delivery-editor-'.length)
    const status = creatorPage.getByTestId(`inbox-status-${briefId}`)
    await status.selectOption('discussing')
    await creatorPage.getByTestId('inbox-filter-discussing').click()
    await expect(brief).toContainText('沟通中')
    await status.selectOption('accepted')
    await creatorPage.getByTestId('inbox-filter-accepted').click()
    const stages = brief.getByTestId('commission-stages')
    await stages.getByTestId('stage-add').click()
    await stages.getByTestId('stage-name-0').fill('CI proof review')
    await stages.getByTestId('stage-note-0').fill('Synthetic review milestone')
    await stages.getByTestId('stage-status-0').selectOption('complete')
    await stages.getByTestId('stage-save').click()
    await expect(stages.getByTestId('stage-save-state')).toContainText('阶段已同步到共享委托')
    await screenshot(creatorPage, 'commission-created.png', brief)
  })

  await check('Upload two synthetic images and publish a shared proof gallery', async () => {
    await brief.locator('[data-testid^="delivery-editor-"]').click()
    const artworkPaths = []
    for (const [index, dimensions] of [[640, 480], [480, 640]].entries()) {
      const [width, height] = dimensions
      const artworkPath = join(runtimeDirectory, `ci-proof-${index + 1}.svg`)
      await writeFile(artworkPath, `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="${index ? '#d9e8ff' : '#fce4ec'}"/><circle cx="${width / 2}" cy="${height / 2}" r="120" fill="${index ? '#5475a8' : '#b45278'}"/><text x="24" y="40" font-size="24" fill="#222">CI sample proof ${index + 1}</text></svg>`, { mode: 0o600 })
      artworkPaths.push(artworkPath)
    }
    await creatorPage.getByTestId('delivery-upload-input').setInputFiles(artworkPaths)
    await expect(creatorPage.getByTestId('delivery-file-select')).toHaveCount(2)
    await openInbox(creatorPage)
    await creatorPage.getByTestId('inbox-filter-accepted').click()
    await creatorPage.getByTestId(`proof-gallery-create-${briefId}`).click()
    await creatorPage.getByTestId('proof-gallery-title').fill(galleryTitle)
    const choices = creatorPage.getByTestId(/^gallery-item-/)
    await expect(choices).toHaveCount(2)
    for (const choice of await choices.all()) {
      artworkIds.push((await choice.getAttribute('data-testid')).slice('gallery-item-'.length))
      await choice.check()
    }
    await creatorPage.getByTestId('proof-gallery-save').click()
    const shareLink = creatorPage.getByTestId('proof-gallery-share-link')
    await expect(shareLink).toBeVisible()
    shareUrl = await shareLink.inputValue()
    secrets.add(shareUrl)
    const parsedShareUrl = new URL(shareUrl)
    secrets.add(decodeURIComponent(parsedShareUrl.hash.split('/').at(-1)))
    assert.equal(parsedShareUrl.origin, new URL(baseUrl).origin)
    assert.match(parsedShareUrl.hash, /^#\/proof-gallery\/[^?]+$/)
    assert.equal(shareUrl.includes('editorKey'), false)
    await screenshot(creatorPage, 'proof-gallery-published.png')
    await openInbox(creatorPage)
    await creatorPage.getByTestId('inbox-filter-accepted').click()
  })

  const feedback = creatorPage.getByTestId(`proof-feedback-summary-${briefId}`)
  const [firstId, secondId] = artworkIds
  await check('An isolated mobile client browses both fully loaded proof images', async () => {
    await clientPage.goto(shareUrl)
    await clientPage.getByLabel(/语言|Language|言語/).selectOption('zh-CN')
    await expect(clientPage.getByRole('heading', { name: galleryTitle, exact: true })).toBeVisible()
    results.proofImages = await inspectProofImages(clientPage, artworkIds)
    assert.equal(await clientPage.evaluate(() => JSON.parse(localStorage.getItem('momo-commission-briefs-v1') || '[]').length), 0)
    assert.equal(await clientPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false)
    await screenshot(clientPage, 'client-proof-browsing.png')
    await clientPage.getByTestId('proof-version-compare-open').first().click()
    await expect(clientPage.getByTestId('proof-version-comparison')).toBeVisible()
    await clientPage.getByTestId('comparison-mode-side-by-side').click()
    for (const testId of ['comparison-before-image', 'comparison-after-image']) {
      const image = clientPage.getByTestId(testId)
      await expect.poll(() => image.evaluate(element => element.complete && element.naturalWidth > 0)).toBe(true)
    }
    await screenshot(clientPage, 'client-proof-comparison.png', clientPage.getByTestId('proof-version-comparison'))
    await clientPage.getByTestId('proof-version-compare-close').click()
  })

  await check('Client feedback synchronizes to the creator summary', async () => {
    await expect(feedback).toBeVisible()
    await clientPage.getByTestId(`proof-status-${firstId}-liked`).click()
    await expect(feedback.getByTestId(`proof-feedback-status-${firstId}`)).toContainText('喜欢', { timeout: 15_000 })
    await clientPage.getByTestId(`proof-status-${secondId}-changes-requested`).click()
    await expect(feedback.getByTestId(`proof-feedback-status-${secondId}`)).toContainText('需修改', { timeout: 15_000 })
    await clientPage.getByTestId(`proof-status-${firstId}-selected`).click()
    await expect(feedback.getByTestId(`proof-feedback-status-${firstId}`)).toContainText('最终选中', { timeout: 15_000 })
    await expect(feedback.locator('dl div').filter({ hasText: '最终选中' }).locator('dd')).toHaveText('1')
    await creatorPage.getByTestId(`proof-gallery-create-${briefId}`).click()
    await expect(creatorPage.getByTestId('proof-gallery-share-link')).toHaveValue(shareUrl)
  })

  await check('Proof images and selections survive an API restart and client reload', async () => {
    await stopService(apiService)
    apiService = startApi()
    await waitFor(`${apiUrl}/health`, apiService)
    await clientPage.reload()
    await inspectProofImages(clientPage, artworkIds)
    await expect(clientPage.getByTestId(`proof-status-${firstId}-selected`)).toHaveAttribute('aria-pressed', 'true')
    await expect(clientPage.getByTestId(`proof-status-${secondId}-changes-requested`)).toHaveAttribute('aria-pressed', 'true')
    await screenshot(clientPage, 'client-proof-recovered.png')
    const recoveredContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
    const recoveredPage = await recoveredContext.newPage()
    observePage(recoveredPage, 'fresh-client')
    await recoveredPage.goto(shareUrl)
    await inspectProofImages(recoveredPage, artworkIds)
    await expect(recoveredPage.getByTestId(`proof-status-${firstId}-selected`)).toHaveAttribute('aria-pressed', 'true')
    await expect(recoveredPage.getByTestId(`proof-status-${secondId}-changes-requested`)).toHaveAttribute('aria-pressed', 'true')
    await recoveredContext.close()
  })

  await check('Creator reload restores commission details, stage, and feedback totals', async () => {
    await openInbox(creatorPage)
    await creatorPage.reload()
    await creatorPage.getByTestId('inbox-filter-accepted').click()
    await expect(brief).toContainText(clientEmail)
    await expect(creatorPage.getByTestId(`inbox-status-${briefId}`)).toHaveValue('accepted')
    const stages = brief.getByTestId('commission-stages')
    await expect(stages.getByTestId('stage-name-0')).toHaveValue('CI proof review')
    await expect(stages.getByTestId('stage-progress-count')).toHaveText('已完成 1 / 1')
    await expect(feedback.getByTestId(`proof-feedback-status-${firstId}`)).toContainText('最终选中')
    await expect(feedback.getByTestId(`proof-feedback-status-${secondId}`)).toContainText('需修改')
    await expect(feedback.locator('dl div').filter({ hasText: '最终选中' }).locator('dd')).toHaveText('1')
    await screenshot(creatorPage, 'creator-feedback-recovered.png', feedback)
  })

  await check('No browser console errors, page errors, or HTTP 5xx responses', async () => {
    for (const [kind, entries] of Object.entries(results.diagnostics)) {
      assert.equal(entries.length, 0, `Unexpected browser diagnostics: ${kind}`)
    }
  })
  results.status = 'passed'
} catch (error) {
  if (!interrupted) results.status = 'failed'
  results.failure = sanitize(error.message)
  console.error(`FAIL ${results.failure}`)
  process.exitCode = 1
} finally {
  await finalize()
}

console.log(`${results.status === 'passed' ? 'PASS' : 'FAIL'} ${command}: ${results.checks.filter(outcome => outcome.status === 'passed').length}/${results.checks.length} checks passed`)
