import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const help = `检查委托收款登记、更正和余额显示的真实浏览器流程。

运行方式：npm run smoke:commission-payments。
查看此说明：npm run smoke:commission-payments -- --help。
流程会创建示例委托，进入独立的收款记录页并填写 300 元委托约定总额，登记 100 元定金和 180 元尾款，再将尾款更正为 200 元。刷新后核对已收 300 元、待收 0 元和“已收齐”，并确认客户页面看不到内部收款备注。测试使用桌面 Chromium 启动本地应用。`

if (process.argv.includes('--help')) {
  process.stdout.write(`${help}\n`)
  process.exit(0)
}

const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const smoke = spawn(npmCommand, [
  'run', 'test:e2e', '--', 'e2e/commission-agreement-payments.spec.js', '--project=desktop-chromium',
], { cwd: root, stdio: 'inherit' })

smoke.on('error', error => {
  process.stderr.write(`无法启动浏览器冒烟测试：${error.message}\n`)
  process.exitCode = 1
})

smoke.on('exit', (code, signal) => {
  process.exitCode = code ?? 1
})
