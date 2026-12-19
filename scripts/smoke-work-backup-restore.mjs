import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect as playwrightExpect } from '@playwright/test'
import { works } from '../src/data/works.js'

const expect = playwrightExpect.configure({ timeout: 30_000 })
const root = fileURLToPath(new URL('../', import.meta.url))
const sourceId = 'cloud-tea'
const copyStorageKey = 'momo-work-duplicates-v1'
const originalStorageKey = 'momo-work-originals-v1'
const exportedTitle = '云端下午茶'
const exportedDescription = '保存后的独立创作：青绿云朵、奶油星光与暖色茶杯。'
const exportedPalette = ['#587c70', '#587c70', '#fff1cc', '#d58d73', '#c2d4dd']
const editedTitle = '云端下午茶 · 备份恢复后独立编辑'
const editedDescription = '从单作品 JSON 备份恢复的独立创作：薄荷云朵与暖色茶杯。'
const editedPalette = ['#246b78', '#246b78', '#fff6db', '#ef996f', '#b9d8b2']
const privateSentinel = 'SMOKE_PRIVATE_CONFIG_MUST_NOT_LEAVE_BROWSER'
const sessionSentinel = 'SMOKE_SESSION_CREDENTIAL_MUST_NOT_BE_EXPORTED'
const otherWork = {
  ...works.find(work => work.id === 'star-postman'),
  id: 'work-copy-unrelated-private-sentinel',
  sourceId: 'star-postman',
  title: 'SMOKE_UNRELATED_WORK_MUST_NOT_BE_EXPORTED',
}
const excludedData = [
  ['private configuration value', privateSentinel],
  ['session credential value', sessionSentinel],
  ['unrelated work ID', otherWork.id],
  ['unrelated work title', otherWork.title],
  ['private configuration key', 'smoke-private-config'],
  ['session credential key', 'smoke-session-credential'],
  ['saved copies storage key', copyStorageKey],
  ['original works storage key', originalStorageKey],
]

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke-work-backup-restore.mjs\n通过真实浏览器下载单作品 JSON，在全新浏览器上下文中选择文件恢复，验证编辑持久化、同名不覆盖、原作不变和非法文件无副作用。可用 WORK_BACKUP_RESTORE_EVIDENCE_DIR 指定证据目录，CHROMIUM_PATH 指定 Chromium。')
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
    'node_modules/vite/bin/vite.js', '--host', '127.0.0.1',
    '--port', String(port), '--strictPort', '--bypass-lock',
  ], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  const captureOutput = chunk => { output += chunk }
  server.stdout.setEncoding('utf8').on('data', captureOutput)
  server.stderr.setEncoding('utf8').on('data', captureOutput)
  return { server, getOutput: () => output }
}

async function waitForApp(url, server, getOutput) {
  let startupError
  server.once('error', error => { startupError = error })
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (startupError) throw startupError
    if (server.exitCode !== null || server.signalCode !== null) {
      throw new Error(`Vite 在启动完成前退出。\n${getOutput()}`)
    }
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(2_000) })).ok) return
    } catch {}
    await delay(200)
  }
  throw new Error(`未能连接 Vite 开发服务：${url}。\n${getOutput()}`)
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

async function storageSnapshot(page) {
  return page.evaluate(() => ({
    localStorage: Object.fromEntries(Object.keys(localStorage).sort()
      .map(key => [key, localStorage.getItem(key)])),
    sessionStorage: Object.fromEntries(Object.keys(sessionStorage).sort()
      .map(key => [key, sessionStorage.getItem(key)])),
  }))
}

async function savedCopies(page) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key) || '[]'), copyStorageKey)
}

function workCard(page, id) {
  return page.locator(`div[data-testid="work-card-${id}"]`)
}

async function enterGallery(page, appUrl) {
  await page.goto(appUrl, { waitUntil: 'domcontentloaded' })
  await page.getByRole('navigation', { name: '主导航' })
    .getByRole('link', { name: '作品集', exact: true }).click()
  await page.waitForURL(/#\/works(?:\?|$)/)
  await expect(workCard(page, sourceId)).toBeVisible()
}

async function selectBackup(page, filePath) {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByTestId('work-backup-import').click(),
  ])
  await chooser.setFiles(filePath)
}

const evidenceDirectory = process.env.WORK_BACKUP_RESTORE_EVIDENCE_DIR
  || await mkdtemp(join(process.env.TMPDIR || tmpdir(), 'work-backup-restore-'))
await mkdir(evidenceDirectory, { recursive: true })
const browserErrors = []
const serverErrors = []
const browserLog = []
const result = { status: 'running', startedAt: new Date().toISOString(), evidenceDirectory, checks: [], screenshots: [] }
let browser
const contexts = []
let exportContext
let restoreContext
let exportPage
let page
let app
let failure

function checked(message) {
  result.checks.push(message)
  console.log(`通过：${message}`)
}

async function screenshot(targetPage, filename) {
  await targetPage.screenshot({ path: join(evidenceDirectory, filename), fullPage: true })
  result.screenshots.push(filename)
}

async function newContext(label) {
  const created = await browser.newContext({ viewport: { width: 1440, height: 1100 }, reducedMotion: 'reduce', acceptDownloads: true })
  contexts.push(created)
  await created.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await created.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 200, body: '' }))
  created.on('page', opened => {
    opened.setDefaultTimeout(30_000)
    opened.setDefaultNavigationTimeout(60_000)
    opened.on('pageerror', error => {
      const message = `[${label}] ${error.stack || error.message}`
      browserErrors.push(message)
      browserLog.push(`PAGEERROR ${message}`)
    })
    opened.on('console', message => {
      browserLog.push(`[${label}] CONSOLE ${message.type()} ${message.text()}`)
      if (message.type() === 'error') browserErrors.push(`[${label}] ${message.text()}`)
    })
    opened.on('requestfailed', request => browserLog.push(`[${label}] REQUESTFAILED ${request.url()} ${request.failure()?.errorText}`))
  })
  created.on('response', response => {
    if (response.status() >= 500) serverErrors.push(`[${label}] ${response.status()} ${response.url()}`)
  })
  return created
}

try {
  console.log(`证据目录：${evidenceDirectory}`)
  const port = await unusedPort()
  const appUrl = `http://127.0.0.1:${port}/momos-atelier/`
  app = startApp(port)
  await waitForApp(appUrl, app.server, app.getOutput)
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] })
  exportContext = await newContext('export')
  await exportContext.addInitScript(({ origin, copyKey, other, privateValue, sessionValue }) => {
    if (location.origin !== origin) return
    if (localStorage.getItem(copyKey) === null) {
      localStorage.setItem(copyKey, JSON.stringify([other]))
      localStorage.setItem('smoke-private-config', JSON.stringify({ privateValue }))
      sessionStorage.setItem('smoke-session-credential', sessionValue)
    }
  }, { origin: new URL(appUrl).origin, copyKey: copyStorageKey, other: otherWork, privateValue: privateSentinel, sessionValue: sessionSentinel })
  exportPage = await exportContext.newPage()
  page = exportPage
  await enterGallery(page, appUrl)
  await expect(workCard(page, otherWork.id)).toBeVisible()
  const sourceCard = workCard(page, sourceId)
  const sourceScene = await sceneGeometry(sourceCard.locator('svg.work-art'))
  const defaultScene = await sceneGeometry(workCard(page, 'sakura-dream').locator('svg.work-art'))
  assert.notDeepEqual(sourceScene, defaultScene, 'The backed-up work must render a non-default SVG scene')
  await sourceCard.locator('.polaroid').click()
  let lightbox = page.getByTestId('work-lightbox')
  await expect(lightbox).toBeVisible()
  const original = await detailSnapshot(lightbox)
  assert.deepEqual(original.scene, sourceScene)
  const originalStorage = await page.evaluate(key => localStorage.getItem(key), originalStorageKey)
  await lightbox.getByTestId('work-close').click()
  await expect(lightbox).toBeHidden()
  await sourceCard.getByTestId('work-copy').click()
  const exportEditor = page.getByTestId('work-copy-editor')
  await expect(exportEditor).toBeVisible()
  await exportEditor.getByTestId('work-copy-title').fill(exportedTitle)
  await exportEditor.getByTestId('work-copy-description').fill(exportedDescription)
  for (const [index, color] of exportedPalette.entries()) await exportEditor.getByTestId(`work-copy-color-${index}`).fill(color)
  const savedEditor = await editorSnapshot(exportEditor)
  assert.deepEqual(savedEditor.palette, exportedPalette)
  assert.deepEqual(savedEditor.scene, sourceScene)
  assert.notDeepEqual(savedEditor.paint, original.paint)
  await exportEditor.getByTestId('work-copy-save').click()
  await expect(exportEditor.getByRole('status')).toContainText('保存')
  await exportEditor.getByTestId('work-copy-close').click()
  await expect(exportEditor).toBeHidden()
  const exportCopies = await savedCopies(page)
  assert.equal(exportCopies.length, 2)
  assert.deepEqual(exportCopies.find(work => work.id === otherWork.id), otherWork)
  const savedExportCopy = exportCopies.find(work => work.id !== otherWork.id)
  assert.notEqual(savedExportCopy.id, sourceId)
  assert.equal(savedExportCopy.sourceId, sourceId)
  assert.equal(savedExportCopy.sceneId, sourceId)
  assert.equal(savedExportCopy.title, exportedTitle)
  assert.equal(savedExportCopy.desc, exportedDescription)
  assert.deepEqual(savedExportCopy.palette, exportedPalette)
  assert.equal(await page.evaluate(key => localStorage.getItem(key), originalStorageKey), originalStorage)
  result.exportedId = savedExportCopy.id
  await workCard(page, savedExportCopy.id).locator('.polaroid').click()
  await expect(lightbox).toBeVisible()
  const exportedDetail = await detailSnapshot(lightbox)
  assert.deepEqual(exportedDetail, { title: exportedTitle, description: exportedDescription, scene: sourceScene, paint: savedEditor.paint })
  const exportStorage = await storageSnapshot(page)
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    lightbox.getByTestId('work-backup-export').click(),
  ])
  assert.equal(await download.failure(), null, 'The browser download must complete')
  assert.match(download.suggestedFilename(), /\.json$/i)
  const backupPath = join(evidenceDirectory, 'backup.json')
  await download.saveAs(backupPath)
  const backupBytes = await readFile(backupPath)
  const backupText = backupBytes.toString('utf8')
  const backup = JSON.parse(backupText)
  assert.deepEqual(Object.keys(backup).sort(), ['exportedAt', 'format', 'version', 'work'])
  assert.equal(backup.format, 'momos-work-backup')
  assert.equal(backup.version, 1)
  assert.equal(new Date(backup.exportedAt).toISOString(), backup.exportedAt)
  assert.deepEqual(backup.work, savedExportCopy, 'All saved copy metadata, including edits and scene provenance, must round-trip without loss')
  for (const [label, sentinel] of excludedData) {
    assert.ok(!backupText.includes(sentinel), `Backup must not include unrelated or private data: ${sentinel}`)
    checked(`下载文件未包含${label}`)
  }
  assert.deepEqual(await storageSnapshot(page), exportStorage, 'Export must not change saved artwork or application state')
  result.download = {
    filename: download.suggestedFilename(),
    bytes: backupBytes.byteLength,
    sha256: createHash('sha256').update(backupBytes).digest('hex'),
    format: backup.format,
    version: backup.version,
    workId: backup.work.id,
    workTitle: backup.work.title,
    workFields: Object.keys(backup.work).sort(),
    exclusionChecks: excludedData.map(([label]) => label),
  }
  console.log(`实际下载文件核验：${result.download.filename}，${result.download.bytes} 字节，SHA-256 ${result.download.sha256}；仅含作品 ${result.download.workId}（${result.download.workTitle}），已通过 ${result.download.exclusionChecks.length} 项其他数据排除断言。`)
  await expect(lightbox.getByTestId('work-backup-notice')).toContainText('外部图片不会打包')
  await expect(lightbox.getByTestId('work-backup-notice')).toContainText('临时图片无法备份')
  checked('作品详情明确提示外部图片不会打包、临时图片无法备份')
  await screenshot(page, '01-exported-saved-copy.png')
  await lightbox.getByTestId('work-close').click()
  await expect(lightbox).toBeHidden()
  await sourceCard.locator('.polaroid').click()
  await expect(lightbox).toBeVisible()
  assert.deepEqual(await detailSnapshot(lightbox), original, 'Creating, editing, and exporting a copy must not change the original')
  await lightbox.getByTestId('work-close').click()
  await expect(lightbox).toBeHidden()
  checked('界面下载的 JSON 仅包含已保存编辑的单件作品及完整元数据，不含其他作品、会话凭据和私有配置')

  restoreContext = await newContext('fresh-restore')
  page = await restoreContext.newPage()
  await enterGallery(page, appUrl)
  assert.deepEqual(await savedCopies(page), [], 'A new browser context must not share exported artwork storage')
  assert.equal(await page.evaluate(key => localStorage.getItem(key), originalStorageKey), null)
  assert.equal(await page.evaluate(() => sessionStorage.getItem('smoke-session-credential')), null)
  assert.equal(await page.evaluate(() => localStorage.getItem('smoke-private-config')), null)
  const freshOriginalStorage = await page.evaluate(key => localStorage.getItem(key), originalStorageKey)
  const initialCardCount = await page.locator('div[data-testid^="work-card-"]').count()
  await selectBackup(page, backupPath)
  await expect.poll(async () => (await savedCopies(page)).length).toBe(1)
  const [restored] = await savedCopies(page)
  assert.notEqual(restored.id, sourceId)
  assert.notEqual(restored.id, backup.work.id)
  assert.ok(restored.id.startsWith('work-copy-'))
  assert.equal(restored.title, original.title, 'The restored copy intentionally shares the original artwork title')
  assert.deepEqual(restored, { ...backup.work, id: restored.id, sourceId: backup.work.sourceId || backup.work.id })
  result.restoredId = restored.id
  const editor = page.getByTestId('work-copy-editor')
  await expect(editor).toBeVisible()
  assert.deepEqual(await editorSnapshot(editor), savedEditor, 'Import opens an editor with exactly the saved exported fields, palette slots, and non-default scene')
  await editor.getByTestId('work-copy-close').click()
  await expect(editor).toBeHidden()
  await expect(workCard(page, restored.id)).toBeVisible()
  assert.equal(await page.locator('div[data-testid^="work-card-"]').count(), initialCardCount + 1)
  assert.equal(await workCard(page, sourceId).count(), 1, 'Restoring a same-title copy must retain exactly one original card')
  await workCard(page, sourceId).locator('.polaroid').click()
  await expect(page.getByTestId('work-lightbox')).toBeVisible()
  assert.deepEqual(await detailSnapshot(page.getByTestId('work-lightbox')), original, 'Restoring a same-title copy must not overwrite the original artwork')
  await page.getByTestId('work-lightbox').getByTestId('work-close').click()
  await expect(page.getByTestId('work-lightbox')).toBeHidden()
  lightbox = page.getByTestId('work-lightbox')
  await workCard(page, restored.id).locator('.polaroid').click()
  await expect(lightbox).toBeVisible()
  assert.deepEqual(await detailSnapshot(lightbox), exportedDetail, 'Restored work keeps its saved title, description, palette rendering, and non-default SVG scene')
  await expect(lightbox.getByTestId('work-detail-dimensions')).toHaveText(`${backup.work.width} × ${backup.work.height} px`)
  await screenshot(page, '02-restored-in-fresh-context.png')
  checked('全新浏览器上下文通过文件选择器恢复独立新 ID，内容、尺寸、调色板和 SVG 场景均一致')

  await lightbox.getByTestId('work-detail-edit').click()
  await expect(editor).toBeVisible()
  const importedEditor = await editorSnapshot(editor)
  assert.deepEqual(importedEditor.palette, backup.work.palette)
  assert.deepEqual(importedEditor.scene, sourceScene)
  assert.deepEqual(importedEditor.paint, exportedDetail.paint)
  await editor.getByTestId('work-copy-title').fill(editedTitle)
  await editor.getByTestId('work-copy-description').fill(editedDescription)
  for (const [index, color] of editedPalette.entries()) await editor.getByTestId(`work-copy-color-${index}`).fill(color)
  const edited = await editorSnapshot(editor)
  assert.deepEqual(edited.palette, editedPalette)
  assert.deepEqual(edited.scene, sourceScene)
  assert.notDeepEqual(edited.paint, exportedDetail.paint)
  await editor.getByTestId('work-copy-save').click()
  await expect(editor.getByRole('status')).toContainText('保存')
  await editor.getByTestId('work-copy-close').click()
  await expect(editor).toBeHidden()
  await page.reload({ waitUntil: 'domcontentloaded' })
  const restoredCard = workCard(page, restored.id)
  await expect(restoredCard).toBeVisible()
  await restoredCard.locator('.polaroid').click()
  await expect(lightbox).toBeVisible()
  assert.deepEqual(await detailSnapshot(lightbox), { title: editedTitle, description: editedDescription, scene: sourceScene, paint: edited.paint })
  await lightbox.getByTestId('work-detail-edit').click()
  await expect(editor).toBeVisible()
  assert.deepEqual(await editorSnapshot(editor), edited, 'Saved editor fields and all palette slots persist through reload and reopen')
  await editor.getByTestId('work-copy-close').click()
  await expect(editor).toBeHidden()
  await workCard(page, sourceId).locator('.polaroid').click()
  await expect(lightbox).toBeVisible()
  assert.deepEqual(await detailSnapshot(lightbox), original, 'Editing the restored copy cannot overwrite the original')
  assert.equal(await page.evaluate(key => localStorage.getItem(key), originalStorageKey), freshOriginalStorage)
  await lightbox.getByTestId('work-close').click()
  await expect(lightbox).toBeHidden()
  await screenshot(page, '03-saved-reloaded-independent-copy.png')
  checked('恢复后的标题、描述和五个色槽可保存并在刷新重开后保留，恢复上下文中的原作及其存储不变')

  await exportPage.reload({ waitUntil: 'domcontentloaded' })
  await expect(workCard(exportPage, sourceId)).toBeVisible()
  assert.deepEqual(await storageSnapshot(exportPage), exportStorage, 'Restoring and editing in a fresh context must not change any source-context storage bytes')
  assert.deepEqual(await savedCopies(exportPage), exportCopies, 'The saved exported copy and unrelated source-context copy must remain unchanged')
  const exportLightbox = exportPage.getByTestId('work-lightbox')
  await workCard(exportPage, sourceId).locator('.polaroid').click()
  await expect(exportLightbox).toBeVisible()
  assert.deepEqual(await detailSnapshot(exportLightbox), original, 'The original in the retained source context must remain unchanged after restore edits')
  assert.equal(await exportPage.evaluate(key => localStorage.getItem(key), originalStorageKey), originalStorage)
  await exportLightbox.getByTestId('work-close').click()
  await expect(exportLightbox).toBeHidden()
  await workCard(exportPage, savedExportCopy.id).locator('.polaroid').click()
  await expect(exportLightbox).toBeVisible()
  assert.deepEqual(await detailSnapshot(exportLightbox), exportedDetail, 'The source-context saved exported work must retain its title, description, scene, and palette after restore edits')
  await expect(exportLightbox.getByTestId('work-detail-dimensions')).toHaveText(`${savedExportCopy.width} × ${savedExportCopy.height} px`)
  await exportLightbox.getByTestId('work-detail-edit').click()
  await expect(exportEditor).toBeVisible()
  assert.deepEqual(await editorSnapshot(exportEditor), savedEditor, 'All saved source-context editor fields and palette slots must remain unchanged after restore edits')
  await exportEditor.getByTestId('work-copy-close').click()
  await expect(exportEditor).toBeHidden()
  assert.deepEqual(await storageSnapshot(exportPage), exportStorage, 'Reopening the source-context original and saved exported work must not alter storage')
  await screenshot(exportPage, '04-source-context-unchanged-after-restore.png')
  checked('恢复编辑后回到原浏览器上下文刷新重开，原作、已备份作品、全部色槽及所有存储字节均保持不变')

  const savedFirstCopy = (await savedCopies(page))[0]
  await selectBackup(page, backupPath)
  await expect.poll(async () => (await savedCopies(page)).length).toBe(2)
  const copiesAfterSecondImport = await savedCopies(page)
  assert.deepEqual(copiesAfterSecondImport[0], savedFirstCopy, 'Reimporting the same source must not overwrite an existing edited restore')
  const secondRestore = copiesAfterSecondImport[1]
  assert.notEqual(secondRestore.id, restored.id)
  assert.notEqual(secondRestore.id, sourceId)
  assert.notEqual(secondRestore.id, backup.work.id)
  assert.deepEqual(secondRestore, { ...backup.work, id: secondRestore.id, sourceId: backup.work.sourceId || backup.work.id })
  await expect(editor).toBeVisible()
  await editor.getByTestId('work-copy-close').click()
  await expect(editor).toBeHidden()
  await expect(workCard(page, secondRestore.id)).toBeVisible()
  assert.equal(await page.locator('div[data-testid^="work-card-"]').count(), initialCardCount + 2)
  assert.equal(await workCard(page, sourceId).count(), 1)
  result.secondRestoredId = secondRestore.id
  checked('重复导入同名作品会生成另一独立 ID，不覆盖原作或已编辑的恢复作品')

  const invalidFiles = [
    { name: 'invalid.json', content: '{"work":', message: /JSON|格式|解析|无效|损坏|无法恢复/i },
    { name: 'unsupported-version.json', content: JSON.stringify({ ...backup, version: backup.version + 1 }), message: /版本|version|支持|无法恢复/i },
    { name: 'unsupported-format.json', content: JSON.stringify({ ...backup, format: 'not-a-work-backup' }), message: /格式|format|支持|无效|无法恢复/i },
  ]
  for (const invalid of invalidFiles) {
    const invalidPath = join(evidenceDirectory, invalid.name)
    await writeFile(invalidPath, invalid.content)
    const beforeInvalid = await storageSnapshot(page)
    const beforeCardIds = await page.locator('div[data-testid^="work-card-"]').evaluateAll(cards => cards.map(card => card.dataset.testid).sort())
    await selectBackup(page, invalidPath)
    const error = page.getByTestId('work-backup-import-error')
    await expect(error).toBeVisible()
    await expect(error).toContainText(invalid.message)
    assert.deepEqual(await storageSnapshot(page), beforeInvalid, `${invalid.name} must not modify even one localStorage byte`)
    assert.deepEqual(await page.locator('div[data-testid^="work-card-"]').evaluateAll(cards => cards.map(card => card.dataset.testid).sort()), beforeCardIds, `${invalid.name} must not leave a partial artwork card`)
    result.checks.push(`${invalid.name}：显示明确错误，存储字节和作品 ID 均未改变`)
  }
  await screenshot(page, '05-invalid-file-no-partial-restore.png')
  assert.equal(await page.evaluate(key => localStorage.getItem(key), originalStorageKey), freshOriginalStorage)
  const permissionAnomalyPattern = /\b(?:NotAllowedError|EACCES|EPERM|ERR_ACCESS_DENIED)\b|permission(?:\s+error|\s+denied|\s+denial)?|权限(?:异常|拒绝)/i
  result.permissionAnomalies = [...browserLog, ...serverErrors, app?.getOutput() || ''].filter(entry => permissionAnomalyPattern.test(entry))
  assert.deepEqual(result.permissionAnomalies, [], 'No permission-related browser or server anomalies are allowed')
  assert.deepEqual(browserErrors, [], 'No browser console errors or pageerrors are allowed')
  assert.deepEqual(serverErrors, [], 'No HTTP 5xx responses are allowed')
  checked('同名原作未被覆盖；损坏 JSON、不支持的版本和格式均显示明确错误且不产生存储变更')
  result.status = 'passed'
  console.log(`单作品备份恢复冒烟验证通过。浏览器控制台及页面错误：${browserErrors.length}；HTTP 5xx 响应：${serverErrors.length}；权限异常：${result.permissionAnomalies.length}。`)
} catch (error) {
  failure = error
  result.status = 'failed'
  result.error = error.stack || error.message
  console.error(`单作品备份恢复冒烟验证失败：${result.error}`)
  if (page && !page.isClosed()) {
    try { await screenshot(page, 'failure.png') } catch (screenshotError) { browserLog.push(`截图失败：${screenshotError.message}`) }
  }
  process.exitCode = 1
} finally {
  for (const created of contexts) {
    try { await created.close() } catch (error) { browserLog.push(`关闭浏览器上下文失败：${error.message}`) }
  }
  try { await browser?.close() } catch (error) { browserLog.push(`关闭浏览器失败：${error.message}`) }
  try { await stopServer(app?.server) } catch (error) { browserLog.push(`停止 Vite 失败：${error.message}`) }
  result.finishedAt = new Date().toISOString()
  result.browserErrors = browserErrors
  result.serverErrors = serverErrors
  result.permissionAnomalies ??= [...browserLog, ...serverErrors, app?.getOutput() || ''].filter(entry => /\b(?:NotAllowedError|EACCES|EPERM|ERR_ACCESS_DENIED)\b|permission(?:\s+error|\s+denied|\s+denial)?|权限(?:异常|拒绝)/i.test(entry))
  if (!failure && (browserErrors.length || serverErrors.length)) {
    result.status = 'failed'
    result.error = '清理过程中发现浏览器或服务端错误。'
    process.exitCode = 1
  }
  await writeFile(join(evidenceDirectory, 'vite.log'), app?.getOutput() || '')
  await writeFile(join(evidenceDirectory, 'browser.log'), `${browserLog.join('\n')}\n`)
  await writeFile(join(evidenceDirectory, 'result.json'), `${JSON.stringify(result, null, 2)}\n`)
  console.log(`证据目录：${evidenceDirectory}`)
}
