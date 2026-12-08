import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const help = `检查委托收退款功能的真实浏览器流程。

运行方式：npm run smoke:commission-payments。
查看此说明：npm run smoke:commission-payments -- --help。
功能支持记录定金、阶段款、尾款和退款，汇总累计收款、累计退款与净实收，并显示剩余或超收金额。
流程会创建“樱花雨中读书的旅人”示例委托，生成 1000 元第一版报价并记录定金、阶段款、尾款和退款；随后生成 1200 元第二版报价，切换应收依据并确认收款记录不变。流程还会刷新并编辑记录、核对超收，再检查中文打印页中的报价版本、收退款明细与金额汇总。`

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
