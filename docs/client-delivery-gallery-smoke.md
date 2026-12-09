# 交付图库真实应用冒烟记录

## 最近一次运行

- 日期：2026-12-09（UTC）
- 命令：`npm ci`，然后运行 `npm run smoke:delivery-gallery`
- 环境：Node.js 22.23.1、Vite 8.4.0、Playwright Chromium；脚本启动本地应用 `http://127.0.0.1:4175/momos-atelier/`
- 结果：通过。终端输出 `Delivery gallery smoke passed. It published the gallery, recorded client changes and approval, and showed both outcomes in the creator inbox.`

## 覆盖流程

冒烟脚本使用合成的委托和作品素材，在真实 Vue 应用与 Chromium 浏览器中完成以下操作：

1. 创作者从委托工作台打开已接受的委托，上传示例作品、填写交付说明并发布交付图库。
2. 浏览器打开应用生成的客户分享链接，检查作品预览、说明和文件大小。
3. 客户提交修改意见；回到创作者工作台确认反馈状态、内容和提交时间。
4. 客户确认成品；再次检查创作者工作台显示已确认状态。
5. 下载单个原文件和 ZIP，核对其中的作品字节与上传内容一致，并检查编辑器和客户画廊在窄屏下没有横向溢出。

此检查只使用仓库中的示例作品和合成委托资料，不读取或写入真实客户资料。应用目前以浏览器本地存储保存数据，因此冒烟流程在同一个浏览器配置文件中切换创作者工作台和客户分享页。
