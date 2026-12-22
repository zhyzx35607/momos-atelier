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
const quoteStorageKey = 'momo-commission-quotes-v1'
const evidenceDirectory = path.resolve(
  process.env.COMMISSION_QUOTE_EVIDENCE_DIR || path.join(root, 'docs/verification/commission-quotes'),
)
const screenshotPaths = {
  firstVersion: path.join(evidenceDirectory, 'commission-quote-v1.png'),
  preservedVersion: path.join(evidenceDirectory, 'commission-quote-v1-preserved-after-edit.png'),
  secondVersion: path.join(evidenceDirectory, 'commission-quote-v2.png'),
}
const resultPath = path.join(evidenceDirectory, 'commission-quote-result.json')

const clientName = 'SMOKE-报价测试客户'
const clientEmail = 'quote-smoke@example.test'
const commissionIdea = 'SMOKE-制作一幅樱花雨中阅读的角色插画，包含人物与背景设计。'
const referenceLink = 'https://example.test/smoke-sakura-reference'
const firstQuote = {
  firstName: '角色插画',
  firstQuantity: '2',
  firstPrice: '500.00',
  secondName: '背景设计',
  secondQuantity: '1',
  secondPrice: '250.00',
  discount: '125.00',
  deposit: '300.00',
  note: 'SMOKE-第 1 版包含两轮小幅修改，确认后 14 天内交付。',
  subtotal: '¥1,250.00',
  total: '¥1,125.00',
  balance: '¥825.00',
}
const secondQuote = {
  firstName: '角色插画（修改）',
  firstQuantity: '2',
  firstPrice: '600.00',
  secondName: '场景背景设计',
  secondQuantity: '1',
  secondPrice: '350.00',
  discount: '100.00',
  deposit: '500.00',
  note: 'SMOKE-第 2 版调整角色细节与背景范围，包含三轮小幅修改。',
  subtotal: '¥1,550.00',
  total: '¥1,450.00',
  balance: '¥950.00',
}

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke_momos_commission_quote.mjs\n启动本地应用并使用 Chromium 验证委托提交、报价草稿刷新恢复、报价版本生成、修改草稿后保留旧版本及第 2 版生成。截图和结果保存在 docs/verification/commission-quotes，可通过 COMMISSION_QUOTE_EVIDENCE_DIR 指定证据目录。')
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
  const configuredTimeout = Number(process.env.COMMISSION_QUOTE_STARTUP_TIMEOUT_MS)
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

async function fillQuote(page, quote) {
  await page.getByTestId('quote-item-name-0').fill(quote.firstName)
  await page.getByTestId('quote-item-quantity-0').fill(quote.firstQuantity)
  await page.getByTestId('quote-item-price-0').fill(quote.firstPrice)
  if (await page.getByTestId('quote-item-name-1').count() === 0) {
    await page.getByTestId('quote-add-item').click()
  }
  await page.getByTestId('quote-item-name-1').fill(quote.secondName)
  await page.getByTestId('quote-item-quantity-1').fill(quote.secondQuantity)
  await page.getByTestId('quote-item-price-1').fill(quote.secondPrice)
  await page.getByTestId('quote-discount').fill(quote.discount)
  await page.getByTestId('quote-deposit').fill(quote.deposit)
  await page.getByTestId('quote-note').fill(quote.note)
}

async function expectQuoteEditor(page, quote) {
  await check(page.getByTestId('quote-item-name-0')).toHaveValue(quote.firstName)
  await check(page.getByTestId('quote-item-quantity-0')).toHaveValue(quote.firstQuantity)
  await check(page.getByTestId('quote-item-price-0')).toHaveValue(quote.firstPrice)
  await check(page.getByTestId('quote-item-name-1')).toHaveValue(quote.secondName)
  await check(page.getByTestId('quote-item-quantity-1')).toHaveValue(quote.secondQuantity)
  await check(page.getByTestId('quote-item-price-1')).toHaveValue(quote.secondPrice)
  await check(page.getByTestId('quote-discount')).toHaveValue(quote.discount)
  await check(page.getByTestId('quote-deposit')).toHaveValue(quote.deposit)
  await check(page.getByTestId('quote-note')).toHaveValue(quote.note)
  await check(page.getByTestId('quote-subtotal')).toHaveText(quote.subtotal)
  await check(page.getByTestId('quote-total')).toHaveText(quote.total)
  await check(page.getByTestId('quote-balance')).toHaveText(quote.balance)
}

async function expectCalculation(page, { subtotal, total, balance }) {
  await check(page.getByTestId('quote-subtotal')).toHaveText(subtotal)
  await check(page.getByTestId('quote-total')).toHaveText(total)
  await check(page.getByTestId('quote-balance')).toHaveText(balance)
}

async function expectPrintVersion(page, versionNumber, quote) {
  const document = page.getByTestId('quote-print-document')
  await check(document).toBeVisible()
  await check(document).toContainText(`第 ${versionNumber} 版`)
  await check(document).toContainText(clientName)
  await check(document).toContainText(quote.firstName)
  await check(document).toContainText(quote.secondName)
  await check(document).toContainText(quote.subtotal)
  await check(document).toContainText(quote.total)
  await check(document).toContainText(quote.note)
  await check(document).toContainText('需求摘要')
  await check(document).toContainText('中尺寸')
  await check(document).toContainText('商业用途')
  await check(document).toContainText('加急')
  await check(document).toContainText(commissionIdea)
  await check(document).toContainText(referenceLink)
  await check(document).not.toContainText(clientEmail)
  await check(page.getByTestId('quote-status')).toHaveText('等待客户确认')
}

async function savedQuoteRecord(page, projectId) {
  return page.evaluate(([key, id]) => {
    const allQuotes = JSON.parse(localStorage.getItem(key) || '{}')
    return allQuotes[id] || null
  }, [quoteStorageKey, projectId])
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
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const page = await context.newPage()
  monitorPage(page, browserErrors)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await page.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 200, body: '' }))
  await page.goto(`${appUrl}#/commission`, { waitUntil: 'domcontentloaded', timeout: 120_000 })
  await check(page.getByTestId('submit-commission')).toBeVisible()

  await page.locator('input[name="artworkType"][value="character"]').check()
  await page.getByTestId('commission-size').selectOption('medium')
  await page.getByTestId('commission-usage').selectOption('commercial')
  await page.getByTestId('commission-deadline').selectOption('rush')
  await page.getByTestId('commission-references').fill(referenceLink)
  await page.getByTestId('commission-name').fill(clientName)
  await page.getByTestId('commission-email').fill(clientEmail)
  await page.getByTestId('commission-idea').fill(commissionIdea)
  await page.getByTestId('submit-commission').click()
  await check(page.getByTestId('commission-submit-status')).toContainText('已保存到画室收件箱')

  await page.getByRole('link', { name: /画室工作台.*委托收件箱/ }).click()
  await check(page).toHaveURL(/#\/commission-inbox$/, { timeout: 30_000 })
  const project = page.getByTestId('commission-inbox-item').filter({ hasText: clientName })
  await check(project).toContainText(clientEmail)
  await check(project).toContainText(commissionIdea)
  const quoteEditorLink = project.getByTestId(/quote-editor-/)
  const href = await quoteEditorLink.getAttribute('href')
  const projectId = decodeURIComponent(href?.match(/\/commission-quotes\/([^/?#]+)/)?.[1] || '')
  assert.ok(projectId, '工作台报价链接包含已提交委托的项目 ID')
  await quoteEditorLink.click()
  await check(page.getByTestId('quote-generate')).toContainText('第 1 版')

  await fillQuote(page, firstQuote)
  await expectQuoteEditor(page, firstQuote)
  await page.getByTestId('quote-save-draft').click()
  await check(page.getByRole('status')).toContainText('报价草稿已保存在此浏览器')
  const firstSavedRecord = await savedQuoteRecord(page, projectId)
  assert.ok(firstSavedRecord, '保存报价草稿会写入委托对应的本地记录')
  assert.equal(firstSavedRecord.versions.length, 0, '保存草稿不会创建报价版本')
  assert.equal(firstSavedRecord.draft.items[0].name, firstQuote.firstName)
  assert.equal(firstSavedRecord.draft.items[1].name, firstQuote.secondName)

  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120_000 })
  await expectQuoteEditor(page, firstQuote)
  await page.getByTestId('quote-generate').click()
  await expectPrintVersion(page, 1, firstQuote)
  await page.getByRole('button', { name: '复制报价全文' }).click()
  await check(page.getByRole('status')).toContainText('报价全文已复制')
  const copiedQuote = await page.evaluate(() => navigator.clipboard.readText())
  assert.ok(copiedQuote.includes('需求摘要'), '复制报价全文包含委托需求摘要')
  assert.ok(copiedQuote.includes('画布尺寸：中尺寸'), '复制报价全文包含委托尺寸')
  assert.ok(copiedQuote.includes(commissionIdea), '复制报价全文包含委托创意说明')
  assert.ok(copiedQuote.includes(referenceLink), '复制报价全文包含参考链接')
  assert.ok(copiedQuote.includes(`报价总额：${firstQuote.total}`), '复制报价全文包含报价总额')
  assert.ok(!copiedQuote.includes(clientEmail), '复制报价全文不包含客户邮箱')
  await page.screenshot({ path: screenshotPaths.firstVersion, fullPage: true })

  await page.getByRole('link', { name: '返回报价编辑' }).click()
  await expectQuoteEditor(page, firstQuote)
  const firstVersionCard = page.locator('.quote-version-card').filter({ hasText: '第 1 版' })
  await check(firstVersionCard).toContainText(firstQuote.total)
  await page.getByTestId('quote-item-price-0').fill(secondQuote.firstPrice)
  await expectCalculation(page, { subtotal: '¥1,450.00', total: '¥1,325.00', balance: '¥1,025.00' })
  await page.getByTestId('quote-item-name-0').fill(secondQuote.firstName)
  await page.getByTestId('quote-item-name-1').fill(secondQuote.secondName)
  await page.getByTestId('quote-item-price-1').fill(secondQuote.secondPrice)
  await expectCalculation(page, { subtotal: '¥1,550.00', total: '¥1,425.00', balance: '¥1,125.00' })
  await page.getByTestId('quote-discount').fill(secondQuote.discount)
  await expectCalculation(page, { subtotal: '¥1,550.00', total: secondQuote.total, balance: '¥1,150.00' })
  await page.getByTestId('quote-deposit').fill(secondQuote.deposit)
  await page.getByTestId('quote-note').fill(secondQuote.note)
  await expectQuoteEditor(page, secondQuote)
  await page.getByTestId('quote-save-draft').click()
  await check(page.getByRole('status')).toContainText('报价草稿已保存在此浏览器')
  const editedSavedRecord = await savedQuoteRecord(page, projectId)
  assert.equal(editedSavedRecord.versions.length, 1, '保存修改后的草稿仍保留第 1 版')
  assert.equal(editedSavedRecord.versions[0].draft.items[0].name, firstQuote.firstName, '第 1 版的项目名称保持不变')
  assert.equal(editedSavedRecord.versions[0].calculation.totalCents, 112_500, '第 1 版的总额保持不变')

  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120_000 })
  await expectQuoteEditor(page, secondQuote)
  await check(page.locator('.quote-version-card')).toHaveCount(1)
  const preservedVersionCard = page.locator('.quote-version-card').filter({ hasText: '第 1 版' })
  await check(preservedVersionCard).toContainText(firstQuote.total)
  await preservedVersionCard.getByRole('link', { name: '查看并复制报价内容 →' }).click()
  await expectPrintVersion(page, 1, firstQuote)
  await page.screenshot({ path: screenshotPaths.preservedVersion, fullPage: true })

  await page.getByRole('link', { name: '返回报价编辑' }).click()
  await expectQuoteEditor(page, secondQuote)
  await check(page.getByTestId('quote-generate')).toContainText('第 2 版')
  await page.getByTestId('quote-generate').click()
  await expectPrintVersion(page, 2, secondQuote)
  await page.screenshot({ path: screenshotPaths.secondVersion, fullPage: true })
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120_000 })
  await expectPrintVersion(page, 2, secondQuote)

  assert.deepEqual(browserErrors, [], `浏览器无 console.error、未捕获页面异常、请求失败或 HTTP 5xx：${browserErrors.join('; ')}`)
  const finalRecord = await savedQuoteRecord(page, projectId)
  assert.equal(finalRecord.versions.length, 2, '第 1 版和第 2 版均保存在报价记录中')
  assert.equal(finalRecord.versions[0].draft.items[0].name, firstQuote.firstName)
  assert.equal(finalRecord.versions[1].draft.items[0].name, secondQuote.firstName)
  assert.equal(finalRecord.versions[1].calculation.totalCents, 145_000)

  const result = {
    result: '通过',
    projectId,
    client: { name: clientName, email: clientEmail },
    checks: [
      '提交合成委托并从工作台打开对应报价编辑器',
      '保存第 1 版报价草稿，刷新后恢复明细、折扣、定金、备注和计算金额',
      '生成并核对第 1 版报价打印页',
      '核对打印页的委托需求摘要、创意说明和参考链接，并验证复制报价全文及隐私字段',
      '逐项修改报价费用并验证实时小计、总额和尾款',
      '修改报价草稿并刷新，确认第 1 版及原有金额和内容仍保留',
      '生成第 2 版并刷新打印页，核对修改后的内容和金额',
      '无 console.error、未捕获页面异常、请求失败或 HTTP 5xx',
    ],
    versions: [
      { version: 1, subtotal: firstQuote.subtotal, total: firstQuote.total, balance: firstQuote.balance },
      { version: 2, subtotal: secondQuote.subtotal, total: secondQuote.total, balance: secondQuote.balance },
    ],
    screenshots: Object.fromEntries(Object.entries(screenshotPaths).map(([name, filePath]) => [name, path.basename(filePath)])),
  }
  await writeFile(resultPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8')
  console.log(`委托报价烟测通过：${result.checks.join('；')}。证据目录：${evidenceDirectory}`)
} finally {
  await context?.close()
  await browser?.close()
  await stopServer(serverProcess)
}
