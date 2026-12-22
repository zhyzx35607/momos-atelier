import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const check = expect.configure({ timeout: 60_000 })

const root = fileURLToPath(new URL('../', import.meta.url))
const appPath = '/momos-atelier/'
const draftStorageKey = 'momo-commission-brief-draft-v1'
const evidenceDirectory = path.resolve(
  process.env.COMMISSION_REVIEW_EVIDENCE_DIR || path.join(root, 'docs/verification/commission-review'),
)
const screenshotPaths = {
  initialPreview: path.join(evidenceDirectory, 'commission-review-initial-preview.png'),
  editedPreview: path.join(evidenceDirectory, 'commission-review-edited-preview.png'),
  narrowPreview: path.join(evidenceDirectory, 'commission-review-narrow-preview.png'),
  restoredPreview: path.join(evidenceDirectory, 'commission-review-restored-preview.png'),
  copySuccess: path.join(evidenceDirectory, 'commission-review-copy-success.png'),
}
const clipboardPath = path.join(evidenceDirectory, 'commission-review-clipboard.txt')
const resultPath = path.join(evidenceDirectory, 'commission-review-result.json')

const initialEntry = {
  artworkType: 'scene',
  size: 'small',
  usage: 'personal',
  deadline: 'standard',
  idea: 'SMOKE-初稿：星光下的森林旅人。\n补充要求：保留旧书封面的星形纹样。',
  referenceText: 'https://example.invalid/commission-review-initial',
}
const editedEntry = {
  artworkType: 'scene',
  size: 'large',
  usage: 'commercial',
  deadline: 'rush',
  idea: 'SMOKE-修改稿：一位旅人在星光花园里阅读旧书。\n具体要求：保留中文题字，并让书页边缘带有暖金色微光。',
  referenceText: 'https://example.invalid/commission-review-edited',
}
const contactDetails = {
  clientName: '[已脱敏姓名]',
  email: 'redacted@example.invalid',
}

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke_momos_commission_review.mjs\n使用已安装的 Chromium 启动应用，验证委托表单填写、完整预览、返回修改、再次预览、刷新续填和实际剪贴板复制，并保存截图。可通过 COMMISSION_REVIEW_EVIDENCE_DIR 指定证据目录。')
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
  const configuredTimeout = Number(process.env.COMMISSION_REVIEW_STARTUP_TIMEOUT_MS)
  const startupTimeout = Number.isFinite(configuredTimeout) && configuredTimeout > 0
    ? configuredTimeout
    : 90_000
  const deadline = Date.now() + startupTimeout
  while (Date.now() < deadline) {
    if (server.exitCode !== null || server.signalCode !== null) {
      throw new Error(`Vite 启动前退出。\n${getOutput()}`)
    }
    try {
      if ((await fetch(url)).ok) return
    } catch {}
    await delay(200)
  }
  throw new Error(`Vite 未能在 ${url} 启动。\n${getOutput()}`)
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

function monitorPage(page, browserErrors) {
  page.on('console', message => {
    if (message.type() === 'error') browserErrors.push(`console.error: ${message.text()}`)
  })
  page.on('pageerror', error => browserErrors.push(`pageerror: ${error.message}`))
  page.on('requestfailed', request => {
    browserErrors.push(`requestfailed: ${request.url()} — ${request.failure()?.errorText || 'unknown error'}`)
  })
  page.on('response', response => {
    if (response.status() >= 500) browserErrors.push(`HTTP ${response.status()}: ${response.url()}`)
  })
}

async function fillEntry(page, fields) {
  await page.locator(`input[name="artworkType"][value="${fields.artworkType}"]`).check()
  await page.getByTestId('commission-size').selectOption(fields.size)
  await page.getByTestId('commission-usage').selectOption(fields.usage)
  await page.getByTestId('commission-deadline').selectOption(fields.deadline)
  await page.getByTestId('commission-idea').fill(fields.idea)
  await page.getByTestId('commission-references').fill(fields.referenceText)
}

async function expectEntry(page, fields) {
  await check(page.locator(`input[name="artworkType"][value="${fields.artworkType}"]`)).toBeChecked()
  await check(page.getByTestId('commission-size')).toHaveValue(fields.size)
  await check(page.getByTestId('commission-usage')).toHaveValue(fields.usage)
  await check(page.getByTestId('commission-deadline')).toHaveValue(fields.deadline)
  await check(page.getByTestId('commission-idea')).toHaveValue(fields.idea)
  await check(page.getByTestId('commission-references')).toHaveValue(fields.referenceText)
}

async function formSnapshot(page) {
  return page.evaluate(() => ({
    artworkType: document.querySelector('input[name="artworkType"]:checked')?.value ?? '',
    size: document.querySelector('[data-testid="commission-size"]')?.value ?? '',
    usage: document.querySelector('[data-testid="commission-usage"]')?.value ?? '',
    deadline: document.querySelector('[data-testid="commission-deadline"]')?.value ?? '',
    idea: document.querySelector('[data-testid="commission-idea"]')?.value ?? '',
    referenceText: document.querySelector('[data-testid="commission-references"]')?.value ?? '',
    clientName: document.querySelector('[data-testid="commission-name"]')?.value ?? '',
    email: document.querySelector('[data-testid="commission-email"]')?.value ?? '',
  }))
}

async function localStorageSnapshot(page) {
  return page.evaluate(() => Object.fromEntries(
    Array.from({ length: localStorage.length }, (_, index) => {
      const key = localStorage.key(index)
      return [key, localStorage.getItem(key)]
    }),
  ))
}

let browser
let context
let serverProcess
const browserErrors = []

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
  context = await browser.newContext({ viewport: { width: 1440, height: 1100 } })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(appUrl).origin })
  const page = await context.newPage()
  monitorPage(page, browserErrors)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await page.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 200, body: '' }))
  await page.goto(`${appUrl}#/commission`, { waitUntil: 'domcontentloaded', timeout: 120_000 })
  await check(page.getByTestId('submit-commission')).toBeVisible()

  const previewButton = page.getByTestId('preview-commission-brief')
  const preview = page.getByTestId('commission-brief-preview')
  await fillEntry(page, initialEntry)
  await page.getByTestId('commission-name').fill(contactDetails.clientName)
  await page.getByTestId('commission-email').fill(contactDetails.email)

  await previewButton.click()
  await check(preview).toBeVisible()
  const initialPreview = await preview.inputValue()
  const initialEstimate = (await page.getByTestId('commission-estimate').textContent()).trim()
  assert.ok(initialPreview.includes(initialEntry.idea), '完整预览包含初始创意说明和换行')
  assert.ok(initialPreview.includes(initialEntry.referenceText), '完整预览包含初始参考链接')
  assert.match(initialPreview, /画作类型：完整场景\n画布尺寸：小尺寸\n使用方式：个人用途\n期望交付时间：时间灵活/, '完整预览包含初始选项的中文标签')
  assert.ok(initialPreview.includes('参考估价（非正式报价）'), '完整预览包含参考估价标题')
  assert.ok(initialPreview.includes(initialEstimate), '完整预览包含页面显示的参考估价金额')
  assert.ok(!initialPreview.includes(contactDetails.clientName), '预览不包含称呼')
  assert.ok(!initialPreview.includes(contactDetails.email), '预览不包含邮箱')
  await page.screenshot({ path: screenshotPaths.initialPreview, fullPage: true })

  await page.getByTestId('copy-brief-preview').click()
  await check(page.getByTestId('commission-copy-status')).toHaveText('需求单已复制。')

  const fieldsBeforeReturnToEdit = await formSnapshot(page)
  await page.getByTestId('cancel-commission-preview').click()
  await check(preview).toHaveCount(0)
  await check(previewButton).toHaveAttribute('aria-expanded', 'false')
  assert.deepEqual(await formSnapshot(page), fieldsBeforeReturnToEdit, '返回修改不会改动已有表单字段')

  await previewButton.click()
  await check(preview).toBeVisible()
  const previewEditCases = [
    ['作品设置', 'edit-commission-preview-artwork', 'commission-size'],
    ['创意说明', 'edit-commission-preview-idea', 'commission-idea'],
    ['参考资料', 'edit-commission-preview-references', 'commission-references'],
    ['预估明细', 'edit-commission-preview-estimate', 'commission-size'],
  ]
  for (const [groupLabel, buttonTestId, fieldTestId] of previewEditCases) {
    const fieldsBeforeGroupEdit = await formSnapshot(page)
    await page.getByTestId(buttonTestId).click()
    await check(preview).toHaveCount(0)
    await check(previewButton).toHaveAttribute('aria-expanded', 'false')
    await check(page.getByTestId(fieldTestId)).toBeFocused()
    assert.deepEqual(await formSnapshot(page), fieldsBeforeGroupEdit, `${groupLabel}编辑入口不会改动已有表单字段`)
    if (buttonTestId !== previewEditCases.at(-1)[1]) {
      await previewButton.click()
      await check(preview).toBeVisible()
    }
  }

  await fillEntry(page, editedEntry)
  await expectEntry(page, editedEntry)
  assert.equal(await page.getByTestId('commission-copy-status').count(), 0, '再次修改表单会清除复制成功提示')
  await previewButton.click()
  await check(preview).toBeVisible()
  const editedPreview = await preview.inputValue()
  const editedEstimate = (await page.getByTestId('commission-estimate').textContent()).trim()
  assert.ok(editedPreview.includes(editedEntry.idea), '再次预览包含修改后的创意说明')
  assert.ok(editedPreview.includes(editedEntry.referenceText), '再次预览包含修改后的参考链接')
  assert.match(editedPreview, /画作类型：完整场景\n画布尺寸：大尺寸\n使用方式：商业用途\n期望交付时间：加急/, '再次预览包含修改后的选项标签')
  assert.ok(editedPreview.includes(editedEstimate), '再次预览包含修改后的参考估价金额')
  assert.ok(!editedPreview.includes(initialEntry.idea), '再次预览移除了初始创意说明')
  assert.ok(!editedPreview.includes(initialEntry.referenceText), '再次预览移除了初始参考链接')
  assert.ok(!editedPreview.includes(contactDetails.clientName), '再次预览不包含称呼')
  assert.ok(!editedPreview.includes(contactDetails.email), '再次预览不包含邮箱')
  await page.screenshot({ path: screenshotPaths.editedPreview, fullPage: true })

  const desktopViewport = page.viewportSize()
  await page.setViewportSize({ width: 390, height: 844 })
  await check(preview).toBeVisible()
  await check.poll(async () => page.evaluate(() => {
    const { clientWidth, scrollWidth } = document.documentElement
    return scrollWidth <= clientWidth
  }), { message: '窄屏需求单预览在视口重排后没有横向溢出' }).toBe(true)
  const narrowLayout = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    viewportWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    matchesCompactNavigation: window.matchMedia('(max-width: 1160px)').matches,
    navigation: (() => {
      const nav = document.querySelector('nav.nav')
      const links = document.querySelector('nav.nav .links')
      if (!nav || !links) return null
      const navStyle = getComputedStyle(nav)
      const linksStyle = getComputedStyle(links)
      return {
        navWidth: nav.getBoundingClientRect().width,
        navCssWidth: navStyle.width,
        navMaxWidth: navStyle.maxWidth,
        linksWidth: links.getBoundingClientRect().width,
        linksCssPosition: linksStyle.position,
        linksCssDisplay: linksStyle.display,
        linksCssVisibility: linksStyle.visibility,
      }
    })(),
    overflowingElements: Array.from(document.querySelectorAll('body *'))
      .map(element => {
        const rect = element.getBoundingClientRect()
        return {
          tag: element.tagName,
          testId: element.getAttribute('data-testid'),
          className: typeof element.className === 'string' ? element.className : '',
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          width: Math.round(rect.width),
        }
      })
      .filter(element => element.right > document.documentElement.clientWidth + 1)
      .slice(0, 12),
  }))
  assert.ok(narrowLayout.scrollWidth <= narrowLayout.viewportWidth, `窄屏需求单预览没有横向溢出：${JSON.stringify(narrowLayout)}`)
  await page.screenshot({ path: screenshotPaths.narrowPreview, fullPage: true })
  if (desktopViewport) await page.setViewportSize(desktopViewport)

  const fieldsBeforeSave = await formSnapshot(page)
  const storageBeforeSave = await localStorageSnapshot(page)
  await page.getByTestId('commission-save-draft').click()
  await check(page.getByTestId('commission-draft-status')).toBeVisible()
  const savedDraftText = await page.evaluate(key => localStorage.getItem(key), draftStorageKey)
  assert.ok(savedDraftText, '保存修改后的表单会写入本地草稿')
  assert.deepEqual(JSON.parse(savedDraftText), {
    version: 1,
    ...editedEntry,
  }, '本地草稿只保存可编辑需求字段，不保存联系方式')
  assert.deepEqual(await formSnapshot(page), fieldsBeforeSave, '保存草稿不会改动当前表单')
  const storageAfterSave = await localStorageSnapshot(page)
  assert.notDeepEqual(storageAfterSave, storageBeforeSave, '保存草稿会更新本地存储')

  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120_000 })
  await check(page.getByTestId('submit-commission')).toBeVisible()
  const resumeButton = page.getByTestId('commission-resume-draft')
  await check(resumeButton).toBeVisible()
  await check(page.getByTestId('commission-name')).toHaveValue('')
  await check(page.getByTestId('commission-email')).toHaveValue('')
  await resumeButton.click()
  await expectEntry(page, editedEntry)
  await check(page.getByTestId('commission-name')).toHaveValue('')
  await check(page.getByTestId('commission-email')).toHaveValue('')

  await previewButton.click()
  await check(preview).toBeVisible()
  const restoredPreview = await preview.inputValue()
  assert.equal(restoredPreview, editedPreview, '刷新后恢复草稿的完整预览与修改后的预览一致')
  assert.ok(!restoredPreview.includes(contactDetails.clientName), '恢复后的预览不包含称呼')
  assert.ok(!restoredPreview.includes(contactDetails.email), '恢复后的预览不包含邮箱')
  await page.screenshot({ path: screenshotPaths.restoredPreview, fullPage: true })

  const fieldsBeforeCopy = await formSnapshot(page)
  const storageBeforeCopy = await localStorageSnapshot(page)
  await page.getByTestId('copy-brief-preview').click()
  await check(page.getByTestId('commission-copy-status')).toHaveText('需求单已复制。')
  const clipboardText = await page.evaluate(() => navigator.clipboard.readText())
  assert.equal(clipboardText, restoredPreview, '实际剪贴板文本与恢复后的完整预览逐字一致')
  assert.deepEqual(await formSnapshot(page), fieldsBeforeCopy, '复制需求单不会改动表单')
  assert.deepEqual(await localStorageSnapshot(page), storageBeforeCopy, '复制需求单不会改动本地存储')
  assert.equal(await page.getByTestId('commission-submit-status').count(), 0, '复制需求单不会提交委托')
  await writeFile(clipboardPath, clipboardText, 'utf8')
  await page.screenshot({ path: screenshotPaths.copySuccess, fullPage: true })

  assert.deepEqual(browserErrors, [], `浏览器无 console.error、未捕获页面异常、请求失败或 HTTP 5xx：${browserErrors.join('; ')}`)
  const result = {
    result: '通过',
    checks: [
      '填写委托表单并核对完整预览中的选项、创意、参考链接与估价',
      '四个预览分组编辑入口均关闭预览、聚焦对应字段且保持表单字段不变',
      '取消预览返回编辑，修改字段后再次预览并移除旧内容',
      '修改表单后清除复制成功提示，并验证窄屏预览无横向溢出',
      '刷新页面后手动恢复本地草稿，联系方式保持为空',
      '实际剪贴板文本与恢复后的预览逐字一致，复制不改动表单、存储或提交状态',
      '无 console.error、未捕获页面异常、请求失败或 HTTP 5xx',
    ],
    screenshots: Object.fromEntries(Object.entries(screenshotPaths).map(([name, filePath]) => [name, path.basename(filePath)])),
    clipboard: path.basename(clipboardPath),
  }
  await writeFile(resultPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8')
  console.log(`委托需求单审阅烟测通过：${result.checks.join('；')}。证据目录：${evidenceDirectory}`)
} finally {
  await context?.close()
  await browser?.close()
  await stopServer(serverProcess)
}
