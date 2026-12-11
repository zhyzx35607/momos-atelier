import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node scripts/smoke-commission-intake.mjs\n启动临时委托 API 与 Vite，验证需求表配置、客户回答提交和委托详情备注。')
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
    if (child.exitCode !== null) throw new Error(`委托 API 已退出，代码：${child.exitCode}`)
    try {
      const response = await fetch(url)
      if (response.ok) return
    } catch { /* API 尚未就绪。 */ }
    await delay(200)
  }
  throw new Error(`委托 API 未能启动：${url}`)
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

await mkdir(join(root, '.data'), { recursive: true })
const runtimeDirectory = await mkdtemp(join(root, '.data', 'commission-intake-smoke-'))
const apiPort = await unusedPort()
const browserPort = await unusedPort()
const apiUrl = `http://127.0.0.1:${apiPort}`
const apiProcess = spawn(process.execPath, [join(root, 'scripts/commission-approvals-api.mjs')], {
  cwd: root,
  env: {
    ...process.env,
    APPROVALS_API_HOST: '127.0.0.1',
    APPROVALS_API_PORT: String(apiPort),
    APPROVALS_DATA_FILE: join(runtimeDirectory, 'records.json'),
    APPROVALS_CORS_ORIGIN: `http://127.0.0.1:${browserPort}`,
  },
  stdio: 'inherit',
})
let testProcess

try {
  await waitFor(`${apiUrl}/health`, apiProcess)
  const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm'
  testProcess = spawn(npmCommand, [
    'run', 'test:e2e', '--', 'e2e/commission-intake.spec.js', '--project=desktop-chromium',
  ], {
    cwd: root,
    env: {
      ...process.env,
      PLAYWRIGHT_TEST_PORT: String(browserPort),
      VITE_COMMISSION_APPROVALS_API_URL: apiUrl,
    },
    stdio: 'inherit',
  })
  const result = await new Promise((resolve, reject) => {
    testProcess.once('error', reject)
    testProcess.once('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)))
  })
  process.exitCode = result
} catch (error) {
  process.stderr.write(`委托需求收集冒烟检查失败：${error.message}\n`)
  process.exitCode = 1
} finally {
  await stop(testProcess)
  await stop(apiProcess)
  await rm(runtimeDirectory, { recursive: true, force: true })
}
