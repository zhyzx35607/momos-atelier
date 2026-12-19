import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect as playwrightExpect } from '@playwright/test'

const expect = playwrightExpect.configure({ timeout: 30_000 })
const root = fileURLToPath(new URL('../', import.meta.url))
const appPath = '/momos-atelier/'
const sourceId = 'cloud-tea'
const editedTitle = '云端下午茶 · 独立副本'
const editedDescription = '为烟雾测试保存的独立创作：薄荷色云朵与暖色茶杯。'
const editedPalette = ['#246b78', '#246b78', '#fff6db', '#ef996f', '#b9d8b2']

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke-work-copy.mjs\n启动本地 Vite，从首页进入作品集，验证复制非默认 SVG 作品、编辑保存、关闭重开及刷新持久化，同时确认原作不变且浏览器无错误响应。')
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

function startApp(port) {
  const server = spawn(process.execPath, [
    'node_modules/vite/bin/vite.js',
    '--host', '127.0.0.1',
    '--port', String(port),
    '--strictPort',
    '--bypass-lock',
  ], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  const captureOutput = chunk => { output = (output + chunk).slice(-16_000) }
  server.stdout.setEncoding('utf8').on('data', captureOutput)
  server.stderr.setEncoding('utf8').on('data', captureOutput)
  return { server, getOutput: () => output }
}

async function waitForApp(url, server, getOutput) {
  let startupError
  server.once('error', error => { startupError = error })
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (startupError) throw new Error(`Unable to start Vite.\n${startupError.message}`)
    if (server.exitCode !== null || server.signalCode !== null) {
      throw new Error(`Vite exited before starting.\n${getOutput()}`)
    }
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(2_000) })).ok) return
    } catch {}
    await delay(200)
  }
  throw new Error(`Vite did not become reachable at ${url}.\n${getOutput()}`)
}

async function stopServer(server) {
  if (!server || server.exitCode !== null || server.signalCode !== null) return
  const exited = new Promise(resolve => server.once('exit', resolve))
  server.kill('SIGTERM')
  const stopped = await Promise.race([exited.then(() => true), delay(2_000).then(() => false)])
  if (!stopped) {
    server.kill('SIGKILL')
    await exited
  }
}

async function sceneGeometry(svg) {
  const scene = svg.locator('g[stroke-linejoin="round"][stroke-linecap="round"]')
  await expect(scene).toBeVisible()
  return scene.evaluate(group => Array.from(group.children, shape => ({
    tag: shape.tagName,
    geometry: Array.from(shape.attributes)
      .filter(attribute => ['d', 'points', 'x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'x2', 'y1', 'y2', 'transform'].includes(attribute.name))
      .map(attribute => [attribute.name, attribute.value])
      .sort(([firstName], [secondName]) => firstName.localeCompare(secondName)),
  })))
}

async function artworkPaint(svg) {
  return svg.evaluate(element => Array.from(element.querySelectorAll('*'), shape =>
    Array.from(shape.attributes)
      .filter(attribute => ['fill', 'stroke', 'stop-color'].includes(attribute.name) && !attribute.value.startsWith('url('))
      .map(attribute => [attribute.name, attribute.value.toLowerCase()])
      .sort(([firstName], [secondName]) => firstName.localeCompare(secondName))
  ).filter(attributes => attributes.length))
}

async function detailSnapshot(lightbox) {
  const artwork = lightbox.locator('.art svg.work-art').first()
  return {
    title: (await lightbox.locator('.lightbox-header h2').textContent()).trim(),
    description: (await lightbox.locator('.lightbox-details > p').first().textContent()).trim(),
    scene: await sceneGeometry(artwork),
    paint: await artworkPaint(artwork),
  }
}

async function editorSnapshot(editor) {
  const artwork = editor.locator('svg.work-art').first()
  return {
    title: await editor.getByTestId('work-copy-title').inputValue(),
    description: await editor.getByTestId('work-copy-description').inputValue(),
    palette: await editor.locator('input[data-testid^="work-copy-color-"]').evaluateAll(inputs => inputs.map(input => input.value)),
    scene: await sceneGeometry(artwork),
    paint: await artworkPaint(artwork),
  }
}

let browser
let context
let serverProcess
const browserErrors = []
const serverErrors = []

try {
  const port = await unusedPort()
  const appUrl = `http://127.0.0.1:${port}${appPath}`
  const app = startApp(port)
  serverProcess = app.server
  await waitForApp(appUrl, app.server, app.getOutput)

  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  })
  context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  await context.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await context.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 200, body: '' }))
  context.on('page', page => {
    page.on('pageerror', error => browserErrors.push(error.stack || error.message))
    page.on('console', message => {
      if (message.type() === 'error') browserErrors.push(message.text())
    })
  })
  context.on('response', response => {
    if (response.status() >= 500) serverErrors.push(`${response.status()} ${response.url()}`)
  })
  const page = await context.newPage()
  page.setDefaultTimeout(30_000)
  page.setDefaultNavigationTimeout(60_000)
  await page.goto(appUrl, { waitUntil: 'domcontentloaded' })
  const navigation = page.getByRole('navigation', { name: '主导航' })
  await navigation.getByRole('link', { name: '作品集', exact: true }).click()
  await page.waitForURL(/#\/works(?:\?|$)/)

  const sourceCard = page.locator(`button[data-testid="work-card-${sourceId}"]`)
  const defaultCard = page.locator('button[data-testid="work-card-sakura-dream"]')
  await expect(sourceCard).toBeVisible()
  const defaultScene = await sceneGeometry(defaultCard.locator('svg.work-art'))
  const sourceScene = await sceneGeometry(sourceCard.locator('svg.work-art'))
  assert.notDeepEqual(sourceScene, defaultScene, 'The source must use a non-default SVG scene')
  await sourceCard.click()
  const lightbox = page.getByTestId('work-lightbox')
  await expect(lightbox).toBeVisible()
  const original = await detailSnapshot(lightbox)
  assert.deepEqual(original.scene, sourceScene, 'The original artwork details render its own scene')

  await lightbox.getByTestId('work-detail-copy').click()
  const editor = page.getByTestId('work-copy-editor')
  await expect(editor).toBeVisible()
  await editor.getByTestId('work-copy-title').fill(editedTitle)
  await editor.getByTestId('work-copy-description').fill(editedDescription)
  for (const [index, color] of editedPalette.entries()) {
    await editor.getByTestId(`work-copy-color-${index}`).fill(color)
  }
  const edited = await editorSnapshot(editor)
  assert.deepEqual(edited.palette, editedPalette, 'Editing preserves all palette slots, including repeated colors')
  assert.deepEqual(edited.scene, sourceScene, 'Editing the copy keeps the non-default scene')
  assert.notDeepEqual(edited.paint, original.paint, 'The palette changes are rendered in the copy preview')
  await editor.getByTestId('work-copy-save').click()
  await expect(editor.getByRole('status')).toContainText('保存')
  await editor.getByTestId('work-copy-close').click()
  await expect(editor).toBeHidden()
  await expect(lightbox).toBeHidden()

  const copyCard = page.getByRole('button', { name: `${editedTitle} — 打开作品详情`, exact: true })
  await expect(copyCard).toBeVisible()
  const copyTestId = await copyCard.getAttribute('data-testid')
  assert.ok(copyTestId?.startsWith('work-card-'), 'The saved copy exposes its independent artwork ID')
  assert.notEqual(copyTestId, `work-card-${sourceId}`, 'Saving a copy must not replace the source ID')
  const copyId = copyTestId.slice('work-card-'.length)

  const expectedCopy = {
    title: editedTitle,
    description: editedDescription,
    scene: sourceScene,
    paint: edited.paint,
  }
  await copyCard.click()
  await expect(lightbox).toBeVisible()
  assert.deepEqual(await detailSnapshot(lightbox), expectedCopy, 'The saved copy reopens with its edited content, palette, and non-default scene')
  await lightbox.getByTestId('work-detail-edit').click()
  await expect(editor).toBeVisible()
  assert.deepEqual(await editorSnapshot(editor), edited, 'Reopening the saved editor preserves every palette slot, including repeated colors')
  await editor.getByTestId('work-copy-close').click()
  await expect(editor).toBeHidden()
  await expect(lightbox).toBeHidden()
  await sourceCard.click()
  await expect(lightbox).toBeVisible()
  assert.deepEqual(await detailSnapshot(lightbox), original, 'Editing the copy does not change the original artwork')
  await lightbox.getByTestId('work-close').click()
  await expect(lightbox).toBeHidden()

  await page.reload({ waitUntil: 'domcontentloaded' })
  const reloadedCopy = page.locator(`button[data-testid="work-card-${copyId}"]`)
  await expect(reloadedCopy).toBeVisible()
  assert.deepEqual(await sceneGeometry(reloadedCopy.locator('svg.work-art')), sourceScene, 'The copy card keeps its non-default scene after reloading')
  await reloadedCopy.click()
  await expect(lightbox).toBeVisible()
  assert.deepEqual(await detailSnapshot(lightbox), expectedCopy, 'The edited copy remains saved after a full page reload')
  await lightbox.getByTestId('work-detail-edit').click()
  await expect(editor).toBeVisible()
  assert.deepEqual(await editorSnapshot(editor), edited, 'Reloading preserves the saved editor fields and all five palette slots')
  await editor.getByTestId('work-copy-close').click()
  await expect(editor).toBeHidden()
  await expect(lightbox).toBeHidden()
  await sourceCard.click()
  await expect(lightbox).toBeVisible()
  assert.deepEqual(await detailSnapshot(lightbox), original, 'The original artwork is unchanged after reloading')
  await lightbox.getByTestId('work-close').click()
  await expect(lightbox).toBeHidden()

  assert.deepEqual(browserErrors, [], 'The flow should not produce console errors or pageerrors')
  assert.deepEqual(serverErrors, [], 'The flow should not produce HTTP 5xx responses')
  console.log('Work copy smoke passed: real home entry, independent copy editing, saved content, reopen/reload persistence, unchanged original, and non-default SVG scene verified.')
  console.log('Browser console/page errors: 0. HTTP 5xx responses: 0.')
} catch (error) {
  if (browserErrors.length) console.error('Browser errors:', browserErrors.join('\n'))
  if (serverErrors.length) console.error('HTTP 5xx responses:', serverErrors.join('\n'))
  throw error
} finally {
  try {
    await context?.close()
  } finally {
    try {
      await browser?.close()
    } finally {
      await stopServer(serverProcess)
    }
  }
}
