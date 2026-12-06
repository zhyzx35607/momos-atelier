# 饿饿的云端画室

一个以 Vue 3 和 Vite 构建的插画师作品集与项目管理演示应用，包含作品展示、委托收件箱、客户交付画廊和版本批注。界面支持简体中文、英语和日语。

## 功能亮点

- **作品集与手帐**：浏览插画、主题分类和工作室日志。
- **委托工作台**：收集需求、计算报价、管理项目进度并生成客户分享入口。
- **客户交付画廊**：选择作品并发布交付内容，客户可查看已分享的画廊。
- **画面定位批注**：客户可在已分享的作品版本上点选位置、留言和回复。画师可筛选待处理意见、跳转到标记位置、回复并标记完成。意见按版本保存，切换版本不会混在一起。
- **版本审阅与比较**：管理作品版本、逐条处理修改意见，并查看现有版本比较视图。
- **原创审阅示例**：`public/artwork-positioned-feedback-v1.svg` 与 `public/artwork-positioned-feedback-v2.svg` 展示同一作品的两个版本，可在画师工作台上传体验。
- **主题与无障碍**：支持日间和夜间主题、响应式布局以及减少动态效果偏好。

项目数据保存在当前浏览器的本地存储中。分享链接用于进入现有客户页面，客户与画师需在同一浏览器配置文件中体验此本地演示数据。

## 安装与运行

需要 Node.js 22 或更高版本。

```bash
npm install
npm run dev
```

打开终端显示的本地地址即可使用。要一次安装并启动开发服务器，可运行：

```bash
npm install && npm run dev
```

## 主要命令

```bash
npm run lint                         # 检查代码规范
npm run typecheck                    # 检查 Vue 与 TypeScript 类型
npm test                             # 运行精简测试
npm run build                        # 构建生产版本
npm run smoke:positioned-feedback    # 启动应用并验证客户批注与画师处理流程
npm run test:e2e                     # 运行浏览器端到端测试
```

画面批注冒烟脚本也可直接运行：

```bash
node scripts/smoke-positioned-feedback.mjs
```

脚本会创建委托、上传两个作品版本、发布客户画廊，以客户身份提交两处批注，再以画师身份回复并完成一项，最后检查版本隔离、定位缩放和重新载入后的保存结果。

## 目录结构

```text
momos-atelier/
├── public/                         # 静态资源与作品示例
├── src/components/                 # 全站共用组件
├── src/features/                   # 委托、客户入口、版本审阅与作品交付功能
├── src/views/                      # 作品集、手帐和委托页面
├── scripts/                        # 端到端冒烟脚本
└── .github/workflows/ci.yml        # 持续集成
```

## 生产构建与部署

```bash
npm run build
npm run preview
```

构建产物位于 `dist/`。部署到 Nginx 时，将站点根目录指向 `dist/`，并把未知路径回退到 `index.html`。GitHub Actions 会运行代码检查、类型检查、测试、浏览器端测试和生产构建。

## 设计规范与许可

视觉令牌和组件规范见 [`design-system/MASTER.md`](design-system/MASTER.md)。项目使用 MIT 许可，详见 [`LICENSE`](LICENSE)。
