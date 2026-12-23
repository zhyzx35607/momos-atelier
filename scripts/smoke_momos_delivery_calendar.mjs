import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const appPath = '/momos-atelier/'
const check = expect.configure({ timeout: 30_000 })

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke_momos_delivery_calendar.mjs\n启动临时 Vite 应用并通过真实 Chromium 创建合成委托，验证交付日历的逾期/临近汇总、月份日期格和 .ics 导出。')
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

async function waitFor(url, child, label) {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`${label} 启动前退出（代码 ${child.exitCode ?? child.signalCode}）`)
    }
    try {
      if ((await fetch(url)).ok) return
    } catch {}
    await delay(200)
  }
  throw new Error(`${label} 未能在 ${url} 启动`)
}

async function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  const exited = new Promise(resolve => child.once('exit', resolve))
  child.kill('SIGTERM')
  await Promise.race([exited, delay(2_000)])
  if (child.exitCode === null && child.signalCode === null) {
    child.kill('SIGKILL')
    await exited
  }
}

function monitor(page, errors) {
  page.on('console', message => {
    if (message.type() === 'error') errors.push(`console.error: ${message.text()}`)
  })
  page.on('pageerror', error => errors.push(`pageerror: ${error.message}`))
  page.on('response', response => {
    if (response.status() >= 500) errors.push(`HTTP ${response.status()}: ${response.url()}`)
  })
}

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function dateOffset(offset) {
  const date = new Date()
  date.setHours(12, 0, 0, 0)
  date.setDate(date.getDate() + offset)
  return dateKey(date)
}

async function createCommission(page, record) {
  await page.goto(new URL('#/commission', appUrl).href, { waitUntil: 'domcontentloaded' })
  await page.locator('input[name="artworkType"][value="portrait"]').check()
  await page.getByTestId('commission-size').selectOption('medium')
  await page.getByTestId('commission-usage').selectOption('personal')
  await page.getByTestId('commission-deadline').selectOption('standard')
  await page.getByTestId('commission-name').fill(record.clientName)
  await page.getByTestId('commission-email').fill(record.email)
  await page.getByTestId('commission-idea').fill(record.idea)

  const invalidFields = await page.locator('form').evaluate(form => [...form.querySelectorAll(':invalid')].map(field => ({
    field: field.name || field.getAttribute('data-testid') || field.tagName.toLowerCase(),
    message: field.validationMessage,
  })))
  assert.deepEqual(invalidFields, [], `委托应通过浏览器表单校验：${JSON.stringify(invalidFields)}`)

  await page.getByTestId('submit-commission').click()
  await check(page.getByTestId('commission-submit-status')).toContainText('已保存到画室收件箱')
}

async function setDeliveryDate(page, record) {
  await page.goto(new URL('#/commission-inbox', appUrl).href, { waitUntil: 'domcontentloaded' })
  const commission = page.getByTestId('commission-inbox-item').filter({ hasText: record.clientName })
  await check(commission).toHaveCount(1)

  const dateInput = commission.locator('input[type="date"]')
  const dateInputTestId = await dateInput.getAttribute('data-testid')
  assert.match(dateInputTestId || '', /^delivery-date-input-.+/)
  const briefId = dateInputTestId.slice('delivery-date-input-'.length)
  await dateInput.fill(record.deliveryDate)
  await commission.getByTestId(`save-delivery-date-${briefId}`).click()
  await check(commission.locator('.delivery-deadline-panel time')).toHaveAttribute('datetime', record.deliveryDate)
}

const records = [
  {
    clientName: '日历逾期测试委托',
    email: 'calendar-overdue@example.test',
    idea: '合成逾期日历测试委托，仅用于交付日历冒烟验证。',
    deliveryDate: dateOffset(-2),
    status: 'overdue',
  },
  {
    clientName: '日历临近测试委托',
    email: 'calendar-upcoming@example.test',
    idea: '合成临近日历测试委托，仅用于交付日历冒烟验证。',
    deliveryDate: dateOffset(3),
    status: 'upcoming',
  },
]

const runtimeDirectory = await mkdtemp(join(tmpdir(), 'momos-delivery-calendar-'))
const appPort = await unusedPort()
const appUrl = `http://127.0.0.1:${appPort}${appPath}`
const appProcess = spawn(process.execPath, [
  join(root, 'node_modules/vite/bin/vite.js'),
  '--host', '127.0.0.1',
  '--port', String(appPort),
  '--strictPort',
  '--bypass-lock',
], {
  cwd: root,
  env: process.env,
  stdio: 'inherit',
})

let browser
const browserErrors = []

try {
  await waitFor(appUrl, appProcess, 'Vite 应用')
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  })
  const context = await browser.newContext({
    acceptDownloads: true,
    viewport: { width: 1440, height: 1100 },
  })
  const page = await context.newPage()
  monitor(page, browserErrors)
  await page.emulateMedia({ reducedMotion: 'reduce' })

  for (const [index, record] of records.entries()) {
    if (index > 0) await page.reload({ waitUntil: 'domcontentloaded' })
    await createCommission(page, record)
  }
  for (const record of records) await setDeliveryDate(page, record)

  await page.reload({ waitUntil: 'domcontentloaded' })
  for (const record of records) {
    const commission = page.getByTestId('commission-inbox-item').filter({ hasText: record.clientName })
    await check(commission.locator('.delivery-deadline-panel time')).toHaveAttribute('datetime', record.deliveryDate)
  }

  await page.goto(new URL('#/commission-calendar', appUrl).href, { waitUntil: 'domcontentloaded' })
  const calendar = page.getByTestId('commission-delivery-calendar')
  await check(calendar).toBeVisible()
  await check(page.getByTestId('calendar-overdue-summary').locator('.summary-count')).toHaveText('1')
  await check(page.getByTestId('calendar-upcoming-summary').locator('.summary-count')).toHaveText('1')

  for (const record of records) {
    const urgentEntry = page.locator(`.urgent-${record.status}`).filter({ hasText: record.clientName })
    await check(urgentEntry).toHaveCount(1)
    await check(urgentEntry.locator('time')).toHaveAttribute('datetime', record.deliveryDate)

    const dayCell = calendar.locator(`.day-cell[data-date="${record.deliveryDate}"]`)
    await check(dayCell.locator('.entry-name')).toHaveText(record.clientName)
    await check(dayCell.locator(`.day-entry-${record.status}`)).toHaveCount(1)
  }

  for (const record of records) await page.getByLabel(new RegExp(record.clientName)).check()
  const downloadPromise = page.waitForEvent('download')
  await page.getByTestId('calendar-export').click()
  const download = await downloadPromise
  assert.equal(await download.failure(), null)
  const icsFile = join(runtimeDirectory, 'commission-delivery-calendar.ics')
  await download.saveAs(icsFile)
  await check(page.getByTestId('calendar-download-status')).toContainText('已导出')

  const calendarText = await readFile(icsFile, 'utf8')
  assert.match(calendarText, /^BEGIN:VCALENDAR\r?\n/)
  assert.match(calendarText, /END:VCALENDAR\r?\n$/)
  assert.equal((calendarText.match(/BEGIN:VEVENT/g) || []).length, records.length)
  for (const record of records) {
    assert.ok(calendarText.includes(`DTSTART;VALUE=DATE:${record.deliveryDate.replace(/-/g, '')}`), 'ICS 应包含交付日期')
    assert.ok(calendarText.includes(`SUMMARY:委托交付：${record.clientName}`), 'ICS 应包含委托名称')
    assert.equal(calendarText.includes(record.email), false, 'ICS 不应包含客户邮箱')
    assert.equal(calendarText.includes(record.idea), false, 'ICS 不应包含委托创意说明')
  }

  assert.deepEqual(browserErrors, [], `浏览器无 console.error、未捕获页面异常或 HTTP 5xx：${browserErrors.join('; ')}`)
  console.log(`委托交付日历冒烟通过：${JSON.stringify({
    result: '通过',
    browser: '真实 Chromium',
    sampleCommissionCount: records.length,
    overdueCount: 1,
    upcomingCount: 1,
    urgentListVerified: true,
    monthGridVerified: true,
    calendarExportEvents: records.length,
    privateFieldsExcludedFromExport: true,
  })}`)
  await context.close()
} catch (error) {
  process.stderr.write(`委托交付日历冒烟检查失败：${error.message}\n`)
  process.exitCode = 1
} finally {
  if (browser) await browser.close()
  await stop(appProcess)
  await rm(runtimeDirectory, { recursive: true, force: true })
}
