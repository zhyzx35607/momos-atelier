# 饿饿的云端画室

饿饿的云端画室（Momo’s Atelier）是以插画创作为主题的 Vue 3 单页应用，包含公开作品集、手帐，以及供创作者管理委托和作品交付的工作台。界面支持简体中文、英语和日语，并可切换白昼与夜间主题。

## 功能概览

- **作品与创作**：浏览作品集和手帐，使用画板、作品调色盘等创作页面。
- **委托管理**：收集委托需求、设置交付日期并按进度筛选，维护项目阶段、分项报价和版本，并汇总收款与退款。
- **客户协作**：提供需求填写、方案确认、校稿反馈、选片、版本审阅和最终作品交付等页面；客户确认交付后，工作台会同步显示完成状态。
- **作品整理与导出**：制作可打印的选图册，批量导出带水印预览图，并查看作品版本差异。

委托收款与退款目前是本地记录，不会发起在线支付；可打印收款凭据用于双方核对，不是税务发票。部分客户分享与跨设备协作功能需要配置共享 API；未配置时，委托和创作数据主要保存在当前浏览器中，不会自动同步到其他设备。详见下方“共享 API”。

## 环境要求

- 使用 Node.js 22.22.2 或更新的 Node.js 22.x 版本及 npm；锁定的 jsdom 及其依赖要求至少 Node.js 22.22.2，GitHub Actions 使用 Node.js 22。

## 安装与运行

在仓库根目录执行：

```bash
npm ci
npm run dev
```

打开 Vite 在终端输出的本地地址即可预览应用。

## 常用命令

| 命令 | 用途 |
| --- | --- |
| `npm run dev` | 启动本地开发服务器 |
| `npm run build` | 构建生产静态文件到 `dist/` |
| `npm run preview` | 本地预览生产构建 |
| `npm run lint` | 检查 `src/` 中的 ESLint 规则 |
| `npm run typecheck` | 运行 Vue / TypeScript 类型检查 |
| `npm test` | 运行 Vitest 单元测试 |
| `npm run test:e2e` | 运行 Playwright 浏览器端到端测试 |

运行端到端测试前安装 Chromium：

```bash
npx playwright install chromium
npm run test:e2e
```

Linux 环境若缺少 Chromium 的系统依赖，可运行 `npx playwright install --with-deps chromium` 安装；该命令需要管理员权限。

项目还提供委托、交付画廊、作品导出和选图册等针对性冒烟检查；可在 `package.json` 的 `scripts` 中查看全部 `smoke:*` 命令。选图册冒烟检查需要系统已安装 Poppler（提供 `pdfinfo` 与 `pdftotext`）；CI 会安装 Poppler，并运行作品导出、客户证明画廊等冒烟检查。GitHub Actions 在推送到 `main` 和面向 `main` 的 Pull Request 上运行 lint、类型检查、单元测试、浏览器及冒烟检查和生产构建；只有推送到 `main` 且检查通过后才会部署到 GitHub Pages。

## 共享 API（可选）

多数页面可直接本地体验。若要通过需求表、方案确认、校稿或交付等功能让不同浏览器访问共享数据，需要同时启动仓库内的 API 服务，并在启动 Vite 时设置 `VITE_COMMISSION_APPROVALS_API_URL`。本机试用可在两个终端分别运行：

```bash
# 终端一：启动共享 API，默认监听 127.0.0.1:4174
node scripts/commission-approvals-api.mjs
```

```bash
# 终端二：配置 API 地址并启动前端
VITE_COMMISSION_APPROVALS_API_URL=http://127.0.0.1:4174 npm run dev
```

API 数据默认写入 `.data/commission-approvals.json`。供其他设备使用时，API 与前端都必须部署在客户和创作者可访问的地址，并正确配置主机、CORS 来源和 `VITE_COMMISSION_APPROVALS_API_URL`；不要将本机回环地址 `127.0.0.1` 当作远程服务地址。API 支持通过 `APPROVALS_API_HOST`、`APPROVALS_API_PORT`、`APPROVALS_DATA_FILE` 和 `APPROVALS_CORS_ORIGIN` 设置监听及数据选项。

## 相关资料

- [设计系统](design-system/MASTER.md)
- [选图册使用帮助](docs/contact-sheets.md)
- [水印预览导出说明](docs/watermarked-previews.md)
- [MIT License](LICENSE)
