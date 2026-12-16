import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const projectId = 'commission-gallery-ci-recovery'
const clientName = '合成测试客户'
const clientEmail = 'synthetic-client@example.test'
const briefIdea = '这是一条用于画廊恢复检查的合成委托，不包含真实客户信息。'
const artworkId = 'synthetic-artwork-1'
const artworkName = '合成花卉习作.svg'
const artworkTitle = '花卉习作（合成作品）'

function parseScreenshotDirectory(args) {
  let outputDirectory
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]
    if (argument === '--output-dir') {
      const value = args[index + 1]
      if (!value || value.startsWith('--')) throw new Error('--output-dir 后需要填写输出目录。')
      outputDirectory = resolve(value)
      index += 1
    } else if (argument.startsWith('--output-dir=')) {
      const value = argument.slice('--output-dir='.length)
      if (!value) throw new Error('--output-dir 后需要填写输出目录。')
      outputDirectory = resolve(value)
    } else {
      throw new Error(`未知参数：${argument}`)
    }
  }
  return outputDirectory || join(tmpdir(), `momos-atelier-gallery-ci-recovery-${Date.now()}`)
}

const imageSvg = `
<svg xmlns="http://www.w3.org/2000/svg" width="720" height="540" viewBox="0 0 720 540">
  <rect width="720" height="540" rx="28" fill="#f7e9dd"/>
  <circle cx="360" cy="238" r="124" fill="#efb2c1"/>
  <circle cx="360" cy="238" r="62" fill="#e9c36c"/>
  <path d="M360 300 C350 360 372 402 356 480" fill="none" stroke="#557b68" stroke-width="20" stroke-linecap="round"/>
  <path d="M357 376 C285 340 251 372 275 404 C299 436 337 419 357 376Z" fill="#82a98b"/>
  <path d="M361 420 C428 375 468 401 447 435 C427 468 385 459 361 420Z" fill="#6f977b"/>
  <text x="360" y="505" text-anchor="middle" font-family="sans-serif" font-size="22" fill="#765f6e">合成冒烟测试作品</text>
</svg>`
const artworkDataUrl = `data:image/svg+xml;base64,${Buffer.from(imageSvg).toString('base64')}`
const fixture = {
  brief: {
    id: projectId,
    clientName,
    email: clientEmail,
    idea: briefIdea,
    artworkType: 'character',
    size: 'medium',
    usage: 'personal',
    deadline: 'standard',
    references: [],
    estimate: { total: 1100, currency: 'CNY' },
    status: 'new',
    createdAt: '2026-12-16T00:00:00.000Z',
  },
  files: {
    [projectId]: [{
      id: artworkId,
      name: artworkName,
      type: 'image/svg+xml',
      size: Buffer.byteLength(imageSvg),
      dataUrl: artworkDataUrl,
      versionId: 'synthetic-version-1',
      versionLabel: '合成第 1 版',
      createdAt: '2026-12-16T00:00:00.000Z',
    }],
  },
  delivery: {
    [projectId]: {
      projectId,
      title: 'CI 恢复测试客户画廊',
      clientName,
      deliveryDate: '2026-12-16',
      quoteInfo: '合成测试数据，不包含真实客户信息。',
      note: '仅用于本地画廊恢复检查的合成作品。',
      published: false,
      readOnly: true,
      updatedAt: '2026-12-16T00:00:00.000Z',
      deliverables: [{
        id: artworkId,
        name: artworkName,
        type: 'image/svg+xml',
        size: Buffer.byteLength(imageSvg),
        versionId: 'synthetic-version-1',
        versionLabel: '合成第 1 版',
        title: artworkTitle,
        note: '由此检查脚本生成。',
        isFinal: true,
      }],
    },
  },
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

async function waitFor(url, child) {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`Vite exited (code: ${child.exitCode}, signal: ${child.signalCode})`)
    }
    try {
      const response = await fetch(url)
      if (response.ok) return
    } catch { /* Vite is still starting. */ }
    await delay(200)
  }
  throw new Error(`Vite did not become reachable at ${url}`)
}

async function stop(child) {
  if (!child) return null
  if (child.exitCode !== null || child.signalCode !== null) {
    return { exitCode: child.exitCode, signalCode: child.signalCode }
  }
  const exited = new Promise(resolve => {
    child.once('exit', (exitCode, signalCode) => resolve({ exitCode, signalCode }))
  })
  child.kill('SIGTERM')
  await Promise.race([exited, delay(1500)])
  if (child.exitCode === null && child.signalCode === null) {
    child.kill('SIGKILL')
  }
  return exited
}

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log([
    '用法：node scripts/smoke_gallery_ci_recovery.mjs [--output-dir <目录>]',
    '启动本地 Vite，写入合成委托与作品数据，检查客户画廊预览和返回工作台流程，并保存截图。',
    '默认将截图保存到系统临时目录（可通过 TMPDIR 指定）。',
    '--output-dir <目录>  指定截图和检查证据的输出目录。',
  ].join('\n'))
  process.exit(0)
}

const screenshotDirectory = parseScreenshotDirectory(process.argv.slice(2))
await mkdir(screenshotDirectory, { recursive: true })
const port = await unusedPort()
const baseUrl = `http://127.0.0.1:${port}/momos-atelier/`
const server = spawn(process.execPath, [
  join(root, 'node_modules/vite/bin/vite.js'),
  '--host', '127.0.0.1',
  '--port', String(port),
  '--strictPort',
  '--bypass-lock',
], {
  cwd: root,
  stdio: 'inherit',
})

const browserErrors = { console: [], pageerror: [], http5xx: [] }
const screenshots = []
let browser
let serverExit
try {
  await waitFor(baseUrl, server)
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  })
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()

  page.on('console', message => {
    if (message.type() === 'error') browserErrors.console.push(message.text())
  })
  page.on('pageerror', error => browserErrors.pageerror.push(error.message))
  page.on('response', response => {
    if (response.status() >= 500 && response.status() < 600) {
      browserErrors.http5xx.push(`HTTP ${response.status()}: ${response.url()}`)
    }
  })
  await page.addInitScript(seed => {
    const seedMarker = 'momo-gallery-ci-recovery-seeded-v1'
    if (sessionStorage.getItem(seedMarker) === 'true') return
    localStorage.setItem('momo-commission-briefs-v1', JSON.stringify([seed.brief]))
    localStorage.setItem('momo-delivery-files-v1', JSON.stringify(seed.files))
    localStorage.setItem('momo-deliveries-v1', JSON.stringify(seed.delivery))
    sessionStorage.setItem(seedMarker, 'true')
  }, fixture)

  await page.goto(`${baseUrl}#/commission-inbox`)
  const inboxCard = page.getByTestId('commission-inbox-item').filter({ hasText: clientName })
  await inboxCard.waitFor({ state: 'visible' })
  const editorLink = page.getByTestId(`delivery-editor-${projectId}`)
  await editorLink.waitFor({ state: 'visible' })
  await editorLink.click()
  await page.getByTestId('delivery-editor').waitFor({ state: 'visible' })

  await page.getByTestId('delivery-preview').click()
  const gallery = page.getByTestId('delivery-gallery')
  await gallery.waitFor({ state: 'visible' })
  await page.getByTestId('delivery-gallery-title').getByText('CI 恢复测试客户画廊').waitFor()
  assert.match(await gallery.innerText(), /花卉习作（合成作品）/)
  assert.match(await gallery.innerText(), /合成花卉习作\.svg/)
  const thumbnail = page.getByTestId('delivery-image-preview')
  await thumbnail.waitFor({ state: 'visible' })
  await thumbnail.locator('img').evaluate(image => image.decode())
  assert.equal(await thumbnail.locator('img').evaluate(image => image.naturalWidth), 720, 'The synthetic gallery image decodes')
  const galleryScreenshot = join(screenshotDirectory, 'delivery-gallery.png')
  await page.screenshot({ path: galleryScreenshot, fullPage: true })
  screenshots.push(galleryScreenshot)

  await thumbnail.click()
  const imageDialog = page.getByTestId('delivery-image-dialog')
  await imageDialog.waitFor({ state: 'visible' })
  assert.equal(await imageDialog.evaluate(dialog => dialog.open), true, 'Opening the artwork preview shows the image dialog')
  const fullImage = page.getByTestId('delivery-image-full')
  await fullImage.evaluate(image => image.decode())
  assert.equal(await fullImage.evaluate(image => image.naturalWidth), 720, 'The full-size preview decodes the synthetic artwork')
  const previewScreenshot = join(screenshotDirectory, 'artwork-preview.png')
  await page.screenshot({ path: previewScreenshot, fullPage: true })
  screenshots.push(previewScreenshot)
  await page.getByTestId('delivery-image-close').click()
  await imageDialog.waitFor({ state: 'hidden' })

  await page.getByRole('link', { name: /返回编辑|Back to editing|Back to editor/ }).click()
  await page.getByTestId('delivery-editor').waitFor({ state: 'visible' })
  await page.getByRole('link', { name: /返回工作台|Back to workspace/ }).click()
  await inboxCard.waitFor({ state: 'visible' })
  assert.equal(new URL(page.url()).hash, '#/commission-inbox', 'The gallery flow returns to the creator workspace')
  await inboxCard.getByRole('heading', { name: clientName, exact: true }).waitFor({ state: 'visible' })
  const inboxText = await inboxCard.innerText()
  assert.ok(inboxText.includes(clientEmail), 'The inbox card shows the synthetic email')
  assert.ok(inboxText.includes(briefIdea), 'The inbox card shows the synthetic brief')
  assert.equal(await inboxCard.locator(`a[href="mailto:${clientEmail}"]`).count(), 1, 'The synthetic email is linked in the inbox detail card')
  assert.deepEqual(
    (await inboxCard.locator('.brief-details dd').allTextContents()).map(value => value.trim()),
    ['Character illustration', 'Medium', 'Personal use', 'Flexible schedule'],
    'The inbox detail card preserves the artwork type, size, usage, and deadline',
  )
  assert.equal(await inboxCard.getByTestId(`inbox-status-${projectId}`).inputValue(), fixture.brief.status, 'The commission status is preserved')
  assert.match(await inboxCard.locator('.brief-estimate strong').innerText(), /1,100/, 'The synthetic estimate is preserved')
  await inboxCard.getByTestId('commission-delivery-draft').waitFor({ state: 'visible' })
  const deliverySummary = await inboxCard.getByTestId('commission-delivery-summary').innerText()
  assert.ok(deliverySummary.includes(artworkTitle), 'The inbox detail card shows the final artwork')
  assert.ok(deliverySummary.includes(fixture.delivery[projectId].note), 'The inbox detail card shows the delivery note')
  const inboxScreenshot = join(screenshotDirectory, 'commission-inbox-detail.png')
  await inboxCard.screenshot({ path: inboxScreenshot })
  screenshots.push(inboxScreenshot)
} finally {
  try {
    await browser?.close()
  } finally {
    serverExit = await stop(server)
  }
}

assert.deepEqual(browserErrors, { console: [], pageerror: [], http5xx: [] }, 'Browser errors or HTTP 5xx responses were observed')
console.log(JSON.stringify({
  result: '通过',
  screenshots,
  browserErrors,
  serverExit,
}, null, 2))
