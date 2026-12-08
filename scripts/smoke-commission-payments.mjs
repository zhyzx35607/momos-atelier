import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const help = `检查委托收款与退款的真实浏览器流程。

运行方式：npm run smoke:commission-payments。
查看此说明：npm run smoke:commission-payments -- --help。
流程会创建原创示例委托并生成 1000 元报价，记录定金、阶段款和退款，重开项目后编辑收款记录，检查打印明细并确认原报价版本保留。`

if (process.argv.includes('--help')) {
  process.stdout.write(`${help}\n`)
  process.exit(0)
}

const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const smoke = spawn(npmCommand, [
  'run', 'test:e2e', '--', 'e2e/commission-payments.spec.js', '--project=desktop-chromium',
], { cwd: root, stdio: 'inherit' })

smoke.on('error', error => {
  process.stderr.write(`无法启动 Playwright 冒烟测试：${error.message}\n`)
  process.exitCode = 1
})

smoke.on('exit', (code, signal) => {
  process.exitCode = code ?? 1
})
