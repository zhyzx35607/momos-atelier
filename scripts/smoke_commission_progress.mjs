import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const briefFields = ['id', 'clientName', 'idea', 'artworkType', 'size', 'usage', 'deadline']
const expectedFirst = {
  clientName: '小满（示例客户）',
  currentStage: '线稿绘制中',
  progressDescription: '已完成构图和色彩方案，正在绘制角色线稿。',
  nextStep: '完成线稿后发给你确认',
  stages: [
    { name: '最终交付', date: '2027-03-19', description: '整理高分辨率文件并发送交付链接。', status: 'complete' },
    { name: '草稿', date: '2027-03-05', description: '完成首轮草图并发送客户确认。', status: 'pending' },
  ],
}

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke_commission_progress.mjs\n启动临时真实共享 API，以真实浏览器验证创作者更新、客户刷新/重开与双委托隔离；不使用 Mock。')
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

async function waitFor(url, child) {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`委托共享 API 已退出，代码：${child.exitCode}`)
    try {
      const response = await fetch(url)
      if (response.ok) return
    } catch {}
    await delay(200)
  }
  throw new Error(`委托共享 API 未能启动：${url}`)
}

async function stop(child) {
  if (!child || child.exitCode !== null) return
  const exited = new Promise(resolve => child.once('exit', resolve))
  child.kill('SIGTERM')
  await Promise.race([exited, delay(1500)])
  if (child.exitCode === null) {
    child.kill('SIGKILL')
    await exited
  }
}

function projectStages(portal) {
  return portal.projectStages.map(({ name, date, description, status }) => ({ name, date, description, status }))
}

function progressFields(portal) {
  return {
    currentStage: portal.currentStage,
    progressDescription: portal.progressDescription,
    nextStep: portal.nextStep,
  }
}

function validateBrief(portal) {
  assert.ok(portal?.brief, '共享委托必须包含客户预览数据')
  assert.deepEqual(Object.keys(portal.brief).sort(), [...briefFields].sort(), '共享委托仅保存客户预览所需的脱敏字段')
  assert.equal(typeof portal.briefId, 'string')
  assert.equal(portal.brief.id, portal.briefId)
}

function validateFirstPortal(portal) {
  validateBrief(portal)
  assert.equal(portal.brief.clientName, expectedFirst.clientName)
  assert.deepEqual(progressFields(portal), {
    currentStage: expectedFirst.currentStage,
    progressDescription: expectedFirst.progressDescription,
    nextStep: expectedFirst.nextStep,
  })
  assert.deepEqual(projectStages(portal), expectedFirst.stages)
}

function validateSecondPortal(portal, firstPortal) {
  validateBrief(portal)
  assert.notEqual(portal.briefId, firstPortal.briefId, '第二份委托必须有独立的共享记录')
  assert.notEqual(portal.brief.clientName, firstPortal.brief.clientName, '第二份委托必须属于不同客户')
  assert.ok(portal.currentStage || portal.progressDescription || portal.nextStep, '第二份委托必须保存独立制作进度')
  assert.ok(portal.projectStages.length > 0, '第二份委托必须保存独立阶段')
  assert.notDeepEqual(progressFields(portal), progressFields(firstPortal), '第二份委托的进度不得复用第一份委托')
  assert.notDeepEqual(projectStages(portal), projectStages(firstPortal), '第二份委托的阶段不得复用第一份委托')
}

async function verifyPersistedPortals(apiUrl, dataFile) {
  const records = JSON.parse(await readFile(dataFile, 'utf8'))
  const portals = Object.values(records.clientPortals || {})
  assert.equal(portals.length, 2, '临时共享 API 中应只有第一、第二份委托')

  const firstPortal = portals.find(portal => portal.brief?.clientName === expectedFirst.clientName)
  assert.ok(firstPortal, '临时共享 API 中必须存在第一份示例委托')
  const secondPortal = portals.find(portal => portal.briefId !== firstPortal.briefId)
  assert.ok(secondPortal, '临时共享 API 中必须存在第二份委托')
  validateFirstPortal(firstPortal)
  validateSecondPortal(secondPortal, firstPortal)

  firstPortal.brief.email = 'private@example.com'
  firstPortal.brief.internalNote = 'creator-only note'
  firstPortal.brief.unknownField = 'must not be public'
  firstPortal.projectStages[0].internalNote = 'stage-only note'
  firstPortal.projectStages[0].unknownField = 'must not be public'
  await writeFile(dataFile, `${JSON.stringify(records)}\n`)

  const publicPortals = await Promise.all(portals.map(async portal => {
    const response = await fetch(`${apiUrl}/api/client-portals/${encodeURIComponent(portal.briefId)}`)
    assert.equal(response.status, 200, '客户预览必须能从真实共享 API 读取记录')
    const body = await response.json()
    assert.ok(body.portal, '客户预览 API 必须返回 portal')
    assert.equal(Object.hasOwn(body.portal, 'editorKey'), false, '客户预览 API 不得返回编辑密钥')
    assert.deepEqual(Object.keys(body.portal.brief).sort(), [...briefFields].sort(), '客户 API 不得暴露邮箱或额外私密字段')
    assert.equal(Object.hasOwn(body.portal.brief, 'email'), false, '客户 API 不得返回邮箱')
    assert.equal(Object.hasOwn(body.portal.brief, 'internalNote'), false, '客户 API 不得返回客户备注')
    assert.equal(Object.hasOwn(body.portal.brief, 'unknownField'), false, '客户 API 不得返回未知客户字段')
    assert.equal(Object.hasOwn(body.portal.projectStages[0] || {}, 'internalNote'), false, '客户 API 不得返回阶段备注')
    assert.equal(Object.hasOwn(body.portal.projectStages[0] || {}, 'unknownField'), false, '客户 API 不得返回未知阶段字段')
    assert.deepEqual(progressFields(body.portal), progressFields(portal))
    assert.deepEqual(projectStages(body.portal), projectStages(portal))
    return body.portal
  }))
  assert.equal(publicPortals.length, 2)

  return {
    scenario: '真实浏览器双委托制作进度与隔离',
    sharedApi: '真实临时 API',
    mocksUsed: false,
    creatorUpdatePersisted: true,
    customerFreshOpen: true,
    customerRefreshPersistence: true,
    customerReopenPersistence: true,
    commissionIsolation: true,
    persistedPortalCount: portals.length,
    firstPortalStageCount: firstPortal.projectStages.length,
    secondPortalStageCount: secondPortal.projectStages.length,
    publicApiOmitsEditorKey: true,
  }
}

const runtimeDirectory = await mkdtemp(join(tmpdir(), 'momos-commission-progress-'))
const dataFile = join(runtimeDirectory, 'records.json')
const apiPort = await unusedPort()
const browserPort = await unusedPort()
const apiUrl = `http://127.0.0.1:${apiPort}`
const apiProcess = spawn(process.execPath, [join(root, 'scripts/commission-approvals-api.mjs')], {
  cwd: root,
  env: {
    ...process.env,
    APPROVALS_API_HOST: '127.0.0.1',
    APPROVALS_API_PORT: String(apiPort),
    APPROVALS_DATA_FILE: dataFile,
    APPROVALS_CORS_ORIGIN: `http://127.0.0.1:${browserPort}`,
  },
  stdio: 'inherit',
})
let testProcess

try {
  await waitFor(`${apiUrl}/health`, apiProcess)
  const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm'
  testProcess = spawn(npmCommand, [
    'run', 'test:e2e', '--', 'e2e/commission-milestones.spec.js', '--project=desktop-chromium', '--workers=1',
  ], {
    cwd: root,
    env: {
      ...process.env,
      PLAYWRIGHT_TEST_PORT: String(browserPort),
      VITE_COMMISSION_APPROVALS_API_URL: apiUrl,
    },
    stdio: 'inherit',
  })
  const testExitCode = await new Promise((resolve, reject) => {
    testProcess.once('error', reject)
    testProcess.once('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)))
  })
  if (testExitCode !== 0) throw new Error(`委托制作进度 E2E 失败，代码：${testExitCode}`)

  const result = await verifyPersistedPortals(apiUrl, dataFile)
  if (process.env.COMMISSION_PROGRESS_EVIDENCE_DIR) {
    const evidenceDirectory = process.env.COMMISSION_PROGRESS_EVIDENCE_DIR
    await mkdir(evidenceDirectory, { recursive: true })
    await writeFile(join(evidenceDirectory, 'result.json'), `${JSON.stringify(result, null, 2)}\n`)
  }
  console.log(`制作进度冒烟通过：${JSON.stringify(result)}`)
} catch (error) {
  process.stderr.write(`委托制作进度冒烟检查失败：${error.message}\n`)
  process.exitCode = 1
} finally {
  await stop(testProcess)
  await stop(apiProcess)
  await rm(runtimeDirectory, { recursive: true, force: true })
}
