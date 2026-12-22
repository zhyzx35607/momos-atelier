import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const briefFields = ['id', 'clientName', 'idea', 'artworkType', 'size', 'usage', 'deadline']
const expectedProgress = {
  currentStage: '线稿绘制中',
  progressDescription: '已完成构图和色彩方案，正在绘制角色线稿。',
  nextStep: '完成线稿后发给你确认',
}
const expectedStages = [
  { name: '最终交付', date: '2027-03-19', description: '整理高分辨率文件并发送交付链接。', status: 'complete' },
  { name: '草稿', date: '2027-03-05', description: '完成首轮草图并发送客户确认。', status: 'pending' },
]

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke_momos_commission_progress.mjs\n启动临时真实共享 API，以无邮箱示例委托验证创作者更新、客户预览与刷新持久化；不使用 Mock。')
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
  throw new Error('委托共享 API 未能启动')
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

async function verifyPersistedPortal(apiUrl, dataFile) {
  const records = JSON.parse(await readFile(dataFile, 'utf8'))
  const portals = Object.values(records.clientPortals || {})
  assert.equal(portals.length, 1, '临时共享 API 中应只有本次脱敏示例委托')

  const portal = portals[0]
  assert.equal(portal.brief.clientName, '小满（示例客户）')
  assert.deepEqual(Object.keys(portal.brief).sort(), [...briefFields].sort(), '共享委托仅保存客户预览所需的脱敏字段')
  assert.deepEqual({
    currentStage: portal.currentStage,
    progressDescription: portal.progressDescription,
    nextStep: portal.nextStep,
  }, expectedProgress)
  assert.deepEqual(portal.projectStages.map(({ name, date, description, status }) => ({ name, date, description, status })), expectedStages)

  const response = await fetch(`${apiUrl}/api/client-portals/${encodeURIComponent(portal.briefId)}`)
  assert.equal(response.status, 200, '客户预览必须能从真实共享 API 读取记录')
  const { portal: publicPortal } = await response.json()
  assert.equal(Object.hasOwn(publicPortal, 'editorKey'), false, '客户预览不得返回编辑密钥')
  assert.deepEqual(Object.keys(publicPortal.brief).sort(), [...briefFields].sort(), '客户 API 不得暴露邮箱或额外私密字段')
  assert.deepEqual({
    currentStage: publicPortal.currentStage,
    progressDescription: publicPortal.progressDescription,
    nextStep: publicPortal.nextStep,
  }, expectedProgress)

  return {
    scenario: '脱敏樱花旅人示例委托',
    sharedApi: '真实临时 API',
    mocksUsed: false,
    creatorUpdatePersisted: true,
    customerPreviewLatest: true,
    customerRefreshPersistence: true,
    persistedStageCount: portal.projectStages.length,
    completedStageCount: portal.projectStages.filter(stage => stage.status === 'complete').length,
    progressPercent: 50,
    sampleHasEmail: false,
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

  const result = await verifyPersistedPortal(apiUrl, dataFile)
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
