# 委托报价与收款真实浏览器冒烟记录

## 最近一次运行

- 日期：2026-12-09（UTC）
- 命令：`npm run smoke:commission-quotes -- --workers=1 --trace=off`
- 环境：Node.js 22、Vite 8、Playwright 1.65.1 Chromium；命令启动本地应用 `http://127.0.0.1:4190/momos-atelier/`
- 结果：通过。Playwright 输出 `1 passed (1.6m)`。
- 数据：仅使用内置示例委托和合成报价、付款记录。

## 覆盖流程

在真实 Vue 应用与 Chromium 浏览器中创建 ¥1,000 报价，保存并重新打开草稿，生成并查看第 1 版报价单；录入 ¥300 定金后，页面显示已收 ¥300、待收 ¥700，刷新后金额和付款备注仍正确。
