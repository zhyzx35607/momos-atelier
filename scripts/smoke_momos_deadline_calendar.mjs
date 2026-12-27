import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const appPath = '/momos-atelier/'
const check = expect.configure({ timeout: 30_000 })
const storageKey = 'momo-commission-briefs-v1'
const privateProbes = {
  quote: 'calendar-smoke-private-quote',
  internalNote: 'calendar-smoke-private-note',
  attachment: 'calendar-smoke-private-attachment.png',
  editorKey: 'calendar-smoke-private-editor-key',
}
const startedAt = Date.now()
let waitingStage = '初始化'
let viteStartupMs = null

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke_momos_deadline_calendar.mjs\n启动临时 Vite 应用并通过真实 Chromium 创建合成委托，验证交付日期筛选、无日期提示、月历和真实 .ics 下载。截图默认保存到临时目录，可通过 EVIDENCE_DIR 指定证据目录。')
  process.exit(0)
}

async function unusedPort() {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const probe = createServer()
    await new Promise((resolve, reject) => {
      probe.once('error', reject)
      probe.listen(0, '127.0.0.1', resolve)
    })
    const { port } = probe.address()
    await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()))
    if (port >= 20_000 && port <= 49_000) return port
  }
  throw new Error('未能找到 20000–49000 范围内的空闲端口')
}

async function waitFor(url, child, label) {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`${label} 启动前退出（代码 ${child.exitCode ?? child.signalCode}）`)
    }
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())) })).ok) return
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
  waitingStage = `创建 ${record.clientName}：打开表单`
  console.log(`截止日历等待阶段：${waitingStage}`)
  await page.goto(new URL('#/commission', appUrl).href, { waitUntil: 'domcontentloaded' })
  waitingStage = `创建 ${record.clientName}：选择作品类型`
  await page.locator('input[name="artworkType"][value="portrait"]').check()
  waitingStage = `创建 ${record.clientName}：选择尺寸`
  await page.getByTestId('commission-size').selectOption('medium')
  waitingStage = `创建 ${record.clientName}：填写需求`
  await page.getByTestId('commission-usage').selectOption('personal')
  await page.getByTestId('commission-deadline').selectOption('standard')
  await page.getByTestId('commission-name').fill(record.clientName)
  await page.getByTestId('commission-email').fill(record.email)
  await page.getByTestId('commission-idea').fill(record.idea)

  const invalidFields = await page.locator('form').evaluate(form => [...form.querySelectorAll(':invalid')].map(field => ({
    field: field.name || field.getAttribute('data-testid') || field.tagName.toLowerCase(),
    message: field.validationMessage,
  })))
  assert.deepEqual(invalidFields, [], `${record.clientName} 应通过浏览器表单校验：${JSON.stringify(invalidFields)}`)

  waitingStage = `创建 ${record.clientName}：提交并确认保存`
  await page.getByTestId('submit-commission').click()
  await check(page.getByTestId('commission-submit-status')).toContainText('已保存到画室收件箱')
  await page.getByRole('link', { name: /画室工作台 · 委托收件箱/ }).click()
  await check(page.getByTestId('commission-inbox-item').filter({ hasText: record.clientName })).toHaveCount(1)
}

async function setDeliveryDate(page, record) {
  waitingStage = `保存 ${record.clientName} 的交付日期`
  console.log(`截止日历等待阶段：${waitingStage}`)
  await page.goto(new URL('#/commission-inbox', appUrl).href, { waitUntil: 'domcontentloaded' })
  const commission = page.getByTestId('commission-inbox-item').filter({ hasText: record.clientName })
  await check(commission).toHaveCount(1)

  const dateInput = commission.locator('input[type="date"]')
  const dateInputTestId = await dateInput.getAttribute('data-testid')
  assert.match(dateInputTestId || '', /^delivery-date-input-.+/)
  const briefId = dateInputTestId.slice('delivery-date-input-'.length)
  record.id = briefId
  await dateInput.fill(record.deliveryDate)
  await commission.getByTestId(`save-delivery-date-${briefId}`).click()
  await check(commission.locator('.delivery-deadline-panel time')).toHaveAttribute('datetime', record.deliveryDate)
}

function nextDate(value) {
  const date = new Date(`${value}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10).replace(/-/g, '')
}

function unfoldIcs(value) {
  return value.replace(/\r?\n[ \t]/g, '').split(/\r?\n/).filter(Boolean)
}

function parseIcs(value) {
  const lines = unfoldIcs(value)
  assert.equal(lines[0], 'BEGIN:VCALENDAR')
  assert.equal(lines.at(-1), 'END:VCALENDAR')
  const events = []
  let current = null
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') current = {}
    else if (line === 'END:VEVENT') {
      assert.ok(current, 'ICS 事件应成对出现')
      events.push(current)
      current = null
    } else if (current) {
      const separator = line.indexOf(':')
      if (separator > 0) current[line.slice(0, separator)] = line.slice(separator + 1)
    }
  }
  assert.equal(current, null, 'ICS 事件应正确闭合')
  return { lines, events }
}

function eventMap(parsed) {
  return new Map(parsed.events.map(event => [event.UID, event]))
}

function verifyDownload(parsed, selectedRecords) {
  assert.equal(parsed.events.length, selectedRecords.length, 'ICS 事件数量应等于勾选委托数量')
  const events = eventMap(parsed)
  assert.equal(events.size, selectedRecords.length, 'ICS 不应包含重复 UID')
  for (const record of selectedRecords) {
    const expectedUid = `${encodeURIComponent(record.id)}@momos-atelier`
    const event = events.get(expectedUid)
    assert.ok(event, `ICS 应包含稳定 UID ${expectedUid}`)
    assert.deepEqual(Object.keys(event).sort(), ['DTEND;VALUE=DATE', 'DTSTAMP', 'DTSTART;VALUE=DATE', 'SUMMARY', 'UID'], 'ICS 事件只能包含公开日程字段')
    assert.match(event.DTSTAMP, /^\d{8}T\d{6}Z$/, 'ICS 应包含有效的 UTC 导出时间戳')
    assert.equal(event['DTSTART;VALUE=DATE'], record.deliveryDate.replace(/-/g, ''), 'ICS DTSTART 应匹配交付日期')
    assert.equal(event['DTEND;VALUE=DATE'], nextDate(record.deliveryDate), 'ICS DTEND 应为交付日期次日')
    assert.equal(event.SUMMARY, `委托交付：${record.clientName}`, 'ICS SUMMARY 应包含委托名称')
  }
  const unfolded = parsed.lines.join('\n')
  for (const record of records) {
    if (!selectedRecords.includes(record)) {
      assert.equal(unfolded.includes(record.clientName), false, '未选或无日期委托不应导出')
    }
    assert.equal(unfolded.includes(record.email), false, 'ICS 不应包含客户邮箱')
    assert.equal(unfolded.includes(record.idea), false, 'ICS 不应包含委托创意说明')
  }
  for (const value of Object.values(privateProbes)) {
    assert.equal(unfolded.includes(value), false, 'ICS 不应包含报价、内部备注、附件或编辑密钥探针')
  }
  return events
}

async function screenshot(page, path) {
  await page.screenshot({ path, fullPage: true })
}

const records = [
  {
    clientName: '截止日历逾期委托',
    email: 'deadline-overdue@example.test',
    idea: '截止日历私密逾期说明，仅用于冒烟测试。',
    deliveryDate: dateOffset(-2),
    status: 'overdue',
  },
  {
    clientName: '截止日历临近委托',
    email: 'deadline-upcoming@example.test',
    idea: '截止日历私密临近说明，仅用于冒烟测试。',
    deliveryDate: dateOffset(3),
    status: 'upcoming',
  },
  {
    clientName: '截止日历排期委托',
    email: 'deadline-scheduled@example.test',
    idea: '截止日历私密排期说明，仅用于冒烟测试。',
    deliveryDate: dateOffset(8),
    status: 'scheduled',
  },
  {
    clientName: '截止日历无日期委托',
    email: 'deadline-unscheduled@example.test',
    idea: '截止日历私密无日期说明，仅用于冒烟测试。',
    deliveryDate: '',
    status: 'unscheduled',
  },
]

const runtimeDirectory = await mkdtemp(join(tmpdir(), 'momos-deadline-calendar-'))
const evidenceDirectory = process.env.EVIDENCE_DIR || runtimeDirectory
let appUrl
let appProcess
let browser
let context
let page
const browserErrors = []

try {
  await mkdir(evidenceDirectory, { recursive: true })
  const appPort = await unusedPort()
  appUrl = `http://127.0.0.1:${appPort}${appPath}`
  appProcess = spawn(process.execPath, [
    join(root, 'node_modules/vite/bin/vite.js'),
    '--host', '127.0.0.1',
    '--port', String(appPort),
    '--strictPort',
    '--bypass-lock',
  ], {
    cwd: root,
    env: { ...process.env, VITE_CACHE_DIR: join(runtimeDirectory, '.vite-cache') },
    stdio: 'inherit',
  })
  waitingStage = '等待 Vite 应用'
  await waitFor(appUrl, appProcess, 'Vite 应用')
  viteStartupMs = Date.now() - startedAt
  console.log(`截止日历 Vite 启动耗时：${viteStartupMs}ms`)
  waitingStage = '启动 Chromium'
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  })
  context = await browser.newContext({
    acceptDownloads: true,
    viewport: { width: 1440, height: 1100 },
  })
  page = await context.newPage()
  page.setDefaultTimeout(30_000)
  page.setDefaultNavigationTimeout(30_000)
  monitor(page, browserErrors)
  await page.emulateMedia({ reducedMotion: 'reduce' })

  waitingStage = '打开委托表单并检查空存储'
  await page.goto(new URL('#/commission', appUrl).href, { waitUntil: 'domcontentloaded' })
  await check(page.getByTestId('commission-name')).toBeVisible()
  await page.evaluate(key => {
    localStorage.clear()
    localStorage.removeItem(key)
  }, storageKey)
  assert.equal(await page.evaluate(key => localStorage.getItem(key), storageKey), null, '首个 Chromium 上下文应从空的本地数据开始')

  for (const record of records) await createCommission(page, record)
  for (const record of records.filter(record => record.deliveryDate)) await setDeliveryDate(page, record)

  await page.evaluate(({ key, probes }) => {
    const saved = JSON.parse(localStorage.getItem(key))
    for (const brief of saved) {
      Object.assign(brief, {
        quote: { notes: probes.quote },
        internalNote: probes.internalNote,
        attachments: [{ name: probes.attachment }],
        editorKey: probes.editorKey,
      })
    }
    localStorage.setItem(key, JSON.stringify(saved))
  }, { key: storageKey, probes: privateProbes })
  await page.reload({ waitUntil: 'domcontentloaded' })
  for (const record of records) {
    const commission = page.getByTestId('commission-inbox-item').filter({ hasText: record.clientName })
    await check(commission).toHaveCount(1)
    if (record.deliveryDate) {
      await check(commission.locator('.delivery-deadline-panel time')).toHaveAttribute('datetime', record.deliveryDate)
    } else {
      await check(commission.locator('.delivery-deadline-panel time')).toHaveCount(0)
    }
  }

  waitingStage = '从委托工作台进入交付日历'
  await page.getByRole('link', { name: /^交付日历/ }).click()
  await check(page).toHaveURL(/#\/commission-calendar$/)
  const calendar = page.getByTestId('commission-delivery-calendar')
  await check(calendar).toBeVisible()
  await check(page.getByTestId('calendar-export')).toBeDisabled()
  await check(calendar.locator('.export-list li')).toHaveCount(3)
  await check(page.getByTestId('calendar-overdue-summary').locator('.summary-count')).toHaveText('1')
  await check(page.getByTestId('calendar-upcoming-summary').locator('.summary-count')).toHaveText('1')
  await check(calendar.locator('.urgent-list li')).toHaveCount(2)
  await check(calendar.locator('.urgent-list').filter({ hasText: records[2].clientName })).toHaveCount(0)

  for (const record of records.filter(record => record.deliveryDate)) {
    const exportEntry = calendar.locator('.export-list li').filter({ hasText: record.clientName })
    await check(exportEntry).toHaveCount(1)
    await check(exportEntry.locator('time')).toHaveAttribute('datetime', record.deliveryDate)
    await check(exportEntry.locator(`.status-${record.status}`)).toHaveCount(1)
    waitingStage = `核对月历日期 ${record.deliveryDate}`
    await page.getByTestId('calendar-today').click()
    const today = new Date()
    const monthOffset = (Number(record.deliveryDate.slice(0, 4)) - today.getFullYear()) * 12
      + Number(record.deliveryDate.slice(5, 7)) - today.getMonth() - 1
    for (let month = 0; month < Math.abs(monthOffset); month += 1) {
      await page.getByTestId(monthOffset < 0 ? 'calendar-prev-month' : 'calendar-next-month').click()
    }
    const dayCell = calendar.locator(`.day-cell[data-date="${record.deliveryDate}"]`)
    await check(dayCell).toHaveCount(1)
    await check(dayCell.locator('.entry-name')).toContainText(record.clientName)
    await check(dayCell.locator(`.day-entry-${record.status}`)).toHaveCount(1)
  }
  await page.getByTestId('calendar-today').click()
  await check(calendar.locator('.export-list').filter({ hasText: records[3].clientName })).toHaveCount(0)

  waitingStage = '保存交付日历截图'
  await screenshot(page, join(evidenceDirectory, 'commission-delivery-calendar.png'))

  const selectedRecords = [records[0], records[2]]
  waitingStage = '勾选委托并下载日历'
  for (const record of selectedRecords) await calendar.getByLabel(new RegExp(record.clientName, 'u')).check()
  await check(page.getByTestId('calendar-export')).toContainText('(2)')

  const firstDownloadPromise = page.waitForEvent('download')
  await page.getByTestId('calendar-export').click()
  const firstDownload = await firstDownloadPromise
  assert.equal(await firstDownload.failure(), null)
  const firstIcsPath = join(runtimeDirectory, 'selected-commission-delivery.ics')
  await firstDownload.saveAs(firstIcsPath)
  await check(page.getByTestId('calendar-download-status')).toContainText('已导出')
  const firstIcs = await readFile(firstIcsPath, 'utf8')
  assert.match(firstIcs, /^BEGIN:VCALENDAR\r?\n/)
  assert.match(firstIcs, /END:VCALENDAR\r?\n$/)
  const parsedFirst = parseIcs(firstIcs)
  waitingStage = '解析实际下载的日历文件'
  const firstEvents = verifyDownload(parsedFirst, selectedRecords)

  waitingStage = '再次下载并核对完整日历内容'
  const secondDownloadPromise = page.waitForEvent('download')
  await page.getByTestId('calendar-export').click()
  const secondDownload = await secondDownloadPromise
  assert.equal(await secondDownload.failure(), null)
  const secondIcsPath = join(runtimeDirectory, 'selected-commission-delivery-second.ics')
  await secondDownload.saveAs(secondIcsPath)
  const secondIcs = await readFile(secondIcsPath, 'utf8')
  const secondEvents = verifyDownload(parseIcs(secondIcs), selectedRecords)
  assert.deepEqual([...secondEvents.keys()].sort(), [...firstEvents.keys()].sort(), '重复导出应保留相同 UID')
  assert.deepEqual(unfoldIcs(secondIcs).filter(line => !line.startsWith('DTSTAMP:')), parsedFirst.lines.filter(line => !line.startsWith('DTSTAMP:')), '重复导出除生成时间戳外应保持完整内容一致')
  const downloadEvidence = {
    filename: firstDownload.suggestedFilename(),
    events: parsedFirst.events.map(event => ({
      SUMMARY: event.SUMMARY,
      DTSTART: event['DTSTART;VALUE=DATE'],
      DTEND: event['DTEND;VALUE=DATE'],
    })),
  }
  await writeFile(join(evidenceDirectory, 'calendar-download.json'), `${JSON.stringify(downloadEvidence, null, 2)}\n`)

  waitingStage = '验证隔离上下文中的无日期委托'
  await context.close()
  context = await browser.newContext({
    acceptDownloads: true,
    viewport: { width: 1440, height: 1100 },
  })
  page = await context.newPage()
  page.setDefaultTimeout(30_000)
  page.setDefaultNavigationTimeout(30_000)
  monitor(page, browserErrors)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(new URL('#/commission', appUrl).href, { waitUntil: 'domcontentloaded' })
  await check(page.getByTestId('commission-name')).toBeVisible()
  assert.equal(await page.evaluate(key => localStorage.getItem(key), storageKey), null, '新 Chromium 上下文不应继承本地委托数据')
  const emptyRecord = {
    clientName: '仅无日期的隔离委托',
    email: 'deadline-empty@example.test',
    idea: '隔离空状态的私密说明，仅用于冒烟测试。',
  }
  await createCommission(page, emptyRecord)
  const isolatedBriefs = await page.evaluate(key => JSON.parse(localStorage.getItem(key) || '[]'), storageKey)
  assert.equal(isolatedBriefs.length, 1, '新上下文应只包含当前创建的无日期委托')
  assert.equal(isolatedBriefs[0].deliveryDate || '', '', '隔离委托应没有交付日期')

  await page.getByRole('link', { name: /^交付日历/ }).click()
  const emptyCalendar = page.getByTestId('commission-delivery-calendar')
  await check(emptyCalendar.locator('.empty-calendar')).toBeVisible()
  await check(page.getByTestId('calendar-export')).toBeDisabled()
  await check(emptyCalendar.locator('.export-list')).toHaveCount(0)
  await check(emptyCalendar.locator('.day-entry-list')).toHaveCount(0)
  waitingStage = '保存无日期空状态截图'
  await screenshot(page, join(evidenceDirectory, 'commission-delivery-calendar-empty.png'))

  assert.deepEqual(browserErrors, [], `浏览器无 console.error、未捕获页面异常或 HTTP 5xx：${browserErrors.join('; ')}`)
  console.log(`截止日期日历冒烟通过：${JSON.stringify({
    result: '通过',
    browser: '真实 Chromium',
    sampleCommissionCount: records.length,
    datedCommissionCount: records.filter(record => record.deliveryDate).length,
    selectedExportCount: selectedRecords.length,
    stableUidVerified: true,
    repeatedContentVerified: true,
    privateFieldsExcludedFromExport: true,
    emptyCalendarVerified: true,
    viteStartupMs,
    elapsedMs: Date.now() - startedAt,
    download: downloadEvidence,
    consoleErrors: browserErrors.length,
    screenshots: [
      join(evidenceDirectory, 'commission-delivery-calendar.png'),
      join(evidenceDirectory, 'commission-delivery-calendar-empty.png'),
    ],
  })}`)
} catch (error) {
  const documentState = page ? await Promise.race([
    page.evaluate(() => ({
      url: location.href,
      readyState: document.readyState,
      artworkInputs: [...document.querySelectorAll('input[name="artworkType"]')].map(input => ({ value: input.value, disabled: input.disabled })),
    })).catch(() => null),
    delay(1_000, null),
  ]) : null
  process.stderr.write(`截止日期日历冒烟检查失败：${JSON.stringify({
    firstException: error.stack || String(error),
    waitingStage,
    elapsedMs: Date.now() - startedAt,
    viteStartupMs,
    viteExitCode: appProcess?.exitCode ?? null,
    viteSignal: appProcess?.signalCode ?? null,
    browserErrors,
    documentState,
    exitCode: 1,
  })}\n`)
  process.exitCode = 1
  if (page) {
    try { await screenshot(page, join(evidenceDirectory, 'failure.png')) } catch (screenshotError) {
      process.stderr.write(`失败截图保存失败：${screenshotError.message}\n`)
    }
  }
} finally {
  if (context) await context.close().catch(() => {})
  if (browser) await browser.close().catch(() => {})
  await stop(appProcess)
  await rm(runtimeDirectory, { recursive: true, force: true })
}
