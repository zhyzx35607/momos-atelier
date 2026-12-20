import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const appPath = '/momos-atelier/'
const evidenceDirectory = path.resolve(
  process.env.KEYBOARD_PRIMARY_FLOW_EVIDENCE_DIR || path.join(root, 'docs/verification/keyboard-primary-flow-round-2'),
)

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('Usage: npm run smoke:keyboard-primary-flow\nLaunches Chromium and verifies the keyboard-only commission brief flow with focus evidence.')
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

async function waitForApp(url, server, getOutput) {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (server.exitCode !== null || server.signalCode !== null) {
      throw new Error(`Vite exited before starting.\n${getOutput()}`)
    }
    try {
      if ((await fetch(url)).ok) return
    } catch {}
    await delay(200)
  }
  throw new Error(`Vite did not become reachable at ${url}.\n${getOutput()}`)
}

async function stopServer(server) {
  if (!server || server.exitCode !== null || server.signalCode !== null) return
  const exited = new Promise(resolve => server.once('exit', resolve))
  server.kill('SIGTERM')
  await Promise.race([exited, delay(2_000)])
  if (server.exitCode === null && server.signalCode === null) {
    server.kill('SIGKILL')
    await exited
  }
}

let browser
let serverProcess

try {
  await mkdir(evidenceDirectory, { recursive: true })
  const port = await unusedPort()
  const appUrl = `http://127.0.0.1:${port}${appPath}`
  serverProcess = spawn(process.execPath, [
    'node_modules/vite/bin/vite.js',
    '--host', '127.0.0.1',
    '--port', String(port),
    '--strictPort',
    '--bypass-lock',
  ], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  let serverOutput = ''
  serverProcess.stdout.setEncoding('utf8').on('data', chunk => { serverOutput += chunk })
  serverProcess.stderr.setEncoding('utf8').on('data', chunk => { serverOutput += chunk })
  await waitForApp(appUrl, serverProcess, () => serverOutput)

  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  })
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await page.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 200, body: '' }))
  const runtimeErrors = []
  const serverErrors = []
  page.on('pageerror', error => runtimeErrors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error') runtimeErrors.push(message.text())
  })
  page.on('response', response => {
    if (response.status() >= 500) serverErrors.push(`${response.status()} ${response.url()}`)
  })
  await page.goto(appUrl, { waitUntil: 'domcontentloaded' })

  const navigation = page.getByRole('navigation', { name: '主导航' })
  await expect(navigation).toBeVisible()
  const homeTabStops = [
    ['跳到正文', page.locator('.skip-link')],
    ['回到首页（Logo）', navigation.locator('.logo')],
    ['首页', navigation.getByRole('link', { name: '首页', exact: true })],
    ['作品集', navigation.getByRole('link', { name: '作品集', exact: true })],
    ['收藏夹', navigation.getByRole('link', { name: '收藏夹', exact: true })],
    ['调色盘', navigation.getByRole('link', { name: '调色盘', exact: true })],
    ['手帐', navigation.getByRole('link', { name: '手帐', exact: true })],
    ['委托', navigation.getByRole('link', { name: '委托', exact: true })],
  ]
  const homeTabOrder = []
  for (const [label, target] of homeTabStops) {
    await page.keyboard.press('Tab')
    await expect(target).toBeFocused()
    homeTabOrder.push(label)
    if (label === '跳到正文') {
      await target.screenshot({ path: path.join(evidenceDirectory, 'focus-home-skip-link.png') })
    }
    if (label === '委托') {
      await target.screenshot({ path: path.join(evidenceDirectory, 'focus-home-commission-link.png') })
    }
  }

  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/#\/commission(?:\?|$)/)
  await expect(page.getByRole('heading', { name: '定制一幅属于你的画' })).toBeVisible()
  await expect(page.locator('#main-content')).toBeFocused()
  await page.screenshot({ path: path.join(evidenceDirectory, 'focus-commission-route-main.png') })

  const workspaceLink = page.getByRole('link', { name: /画室工作台 · 委托收件箱/ })
  const artworkRadios = page.getByRole('radio')
  const firstArtworkRadio = artworkRadios.nth(0)
  const routeTabOrder = []
  await page.keyboard.press('Tab')
  await expect(workspaceLink).toBeFocused()
  routeTabOrder.push('画室工作台 · 委托收件箱')
  await workspaceLink.screenshot({ path: path.join(evidenceDirectory, 'focus-commission-workspace-link.png') })
  await page.keyboard.press('Tab')
  await expect(firstArtworkRadio).toBeFocused()
  routeTabOrder.push('画作类型')
  await firstArtworkRadio.screenshot({ path: path.join(evidenceDirectory, 'focus-commission-first-radio.png') })

  await page.keyboard.press('ArrowRight')
  await expect(artworkRadios.nth(1)).toBeChecked()
  const commissionTabOrder = ['画作类型']
  const formStops = [
    ['画布尺寸', page.getByTestId('commission-size')],
    ['使用方式', page.getByTestId('commission-usage')],
    ['期望交付时间', page.getByTestId('commission-deadline')],
    ['创意说明', page.getByTestId('commission-idea')],
    ['参考链接', page.getByTestId('commission-references')],
    ['称呼', page.getByTestId('commission-name')],
    ['邮箱', page.getByTestId('commission-email')],
    ['提交委托需求', page.getByTestId('submit-commission')],
  ]

  for (const [label, target] of formStops) {
    await page.keyboard.press('Tab')
    await expect(target).toBeFocused()
    commissionTabOrder.push(label)
    if (label === '画布尺寸' || label === '使用方式' || label === '期望交付时间') {
      await page.keyboard.press('ArrowDown')
    } else if (label === '创意说明') {
      await page.keyboard.type('希望描绘一位在花园读书的旅人，画面温柔明亮。')
    } else if (label === '称呼') {
      await page.keyboard.type('键盘烟测样本')
    } else if (label === '邮箱') {
      await page.keyboard.type('keyboard-flow@example.invalid')
    } else if (label === '提交委托需求') {
      await target.screenshot({ path: path.join(evidenceDirectory, 'focus-commission-submit-button.png') })
    }
  }

  await page.keyboard.press('Enter')
  await expect(page.getByRole('status').filter({ hasText: '已保存到画室收件箱' })).toBeVisible()
  const storedBriefs = await page.evaluate(() => JSON.parse(localStorage.getItem('momo-commission-briefs-v1') || '[]'))
  assert.equal(storedBriefs.length, 1, 'Submitting from the keyboard should create one commission inbox record')
  const storedBrief = storedBriefs[0]
  assert.match(storedBrief.id, /^commission-/)
  assert.equal(storedBrief.status, 'new')
  assert.equal(storedBrief.artworkType, 'character')
  assert.equal(storedBrief.size, 'medium')
  assert.equal(storedBrief.usage, 'commercial')
  assert.equal(storedBrief.deadline, 'rush')
  assert.equal(storedBrief.idea, '希望描绘一位在花园读书的旅人，画面温柔明亮。')
  assert.deepEqual(storedBrief.references, [])
  assert.equal(storedBrief.clientName, '键盘烟测样本')
  assert.equal(storedBrief.email, 'keyboard-flow@example.invalid')
  assert.equal(storedBrief.estimate.total, 2860)

  assert.deepEqual(runtimeErrors, [], 'The keyboard path should not produce browser errors')
  assert.deepEqual(serverErrors, [], 'The keyboard path should not produce HTTP 5xx responses')

  const evidence = {
    browser: 'Chromium',
    viewport: { width: 1440, height: 1000 },
    homeTabOrder,
    routeEntry: {
      route: '#/commission',
      focusedElementAfterNavigation: 'main#main-content',
      subsequentTabOrder: routeTabOrder,
    },
    commissionFormTabOrder: commissionTabOrder,
    previousBlocker: '上一轮：从“委托”按 Enter 后焦点仍留在导航；再按 8 次 Tab 才到第一个画作类型单选框。',
    result: {
      inboxRecordCount: storedBriefs.length,
      status: storedBrief.status,
      estimateTotal: storedBrief.estimate.total,
      requestedSelectionsVerified: true,
      ideaAndContactVerified: true,
      syntheticContactDataOmitted: true,
    },
    screenshots: [
      'focus-home-skip-link.png',
      'focus-home-commission-link.png',
      'focus-commission-route-main.png',
      'focus-commission-workspace-link.png',
      'focus-commission-first-radio.png',
      'focus-commission-submit-button.png',
    ],
  }
  await writeFile(path.join(evidenceDirectory, 'keyboard-primary-flow.json'), `${JSON.stringify(evidence, null, 2)}\n`)

  await context.close()
  console.log(`Keyboard primary flow smoke passed: home Tab order, route focus recovery, ${commissionTabOrder.length} commission fields, one saved inbox record, and redacted focus evidence in ${evidenceDirectory}.`)
} finally {
  await browser?.close()
  await stopServer(serverProcess)
}
