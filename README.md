# 饿饿的云端画室

基于 Vue 3 与 Vite 构建的插画作品集、手帐博客和创作工作台。画室可以整理委托、审阅作品版本、准备客户画廊，并让客户提交明确的作品选片单。

## 功能亮点

- **长卷式作品集**：首页以天空、云层、空中画廊和梦境之海串起插画故事；作品页支持类别筛选和作品详情查看。
- **手帐与画室主题**：维护博客文章，在白昼与梦境夜主题之间切换；页面动画遵守减少动态效果偏好。
- **委托工作台**：收集客户需求、计算参考估价、维护报价和项目进度。
- **客户画廊与选片单**：客户可在已发布的画廊中勾选作品、保存草稿、填写整体备注并明确提交；再次提交会保留前次快照。艺术家可在项目卡片中核对清单、定位作品、下载 CSV 或打印。
- **作品审阅与交付**：按画面位置记录修改意见、对比作品版本、整理交付文件并生成可下载的画廊。
- **作品预览工具**：上传作品，调整尺寸、格式和水印，预览并导出。

## 安装与运行

需要 Node.js 22 和 npm。在仓库根目录运行：

```bash
# 安装项目依赖
npm ci

# 启动本地开发服务（地址会显示在终端中）
npm run dev

# 检查代码、类型和测试
npm run lint
npm run typecheck
npm test

# 构建可部署版本
npm run build
```

在画室工作台创建或选择项目，打开“准备交付”，添加作品并发布客户画廊。客户通过 `/delivery/项目编号` 打开画廊；艺术家可在工作台对应项目卡片中查看已提交的选片单。

针对性检查命令：

```bash
# 运行完整浏览器端到端检查
npm run test:e2e

# 检查委托估价、提交和工作台收件流程
npm run smoke:commission-builder

# 检查作品修改意见的版本固定行为
npm run smoke:artwork-revisions

# 检查客户选片、草稿、提交历史及艺术家导出与定位
npx playwright test e2e/client-shortlists.spec.js --project=desktop-chromium

# 检查定位修改意见和作品版本对比
npm run smoke:positioned-feedback
node scripts/smoke-artwork-version-compare.mjs

# 查看客户画廊交付冒烟检查的简体中文命令帮助
node scripts/smoke-delivery-gallery.mjs --help
```

## 本地数据说明

当前版本是静态单页应用，委托、画廊和选片数据保存在当前浏览器的本地存储中。客户与艺术家在同一浏览器配置文件中使用共享链接时，可在本机的画廊和工作台之间核对数据；跨设备或跨浏览器同步需要后端存储服务，当前版本不提供该服务。未发布的画廊不会显示客户画廊内容。

## 设计系统

完整颜色、字体、间距和组件规范见 [`design-system/MASTER.md`](design-system/MASTER.md)。主要主题令牌如下：

| 令牌 | 白昼主题 | 梦境夜主题 | 用途 |
| --- | --- | --- | --- |
| `--c-bg` | `#FFF5F7` | `#2B2440` | 页面背景 |
| `--c-bg-soft` | `#F4F1FA` | `#342C4D` | 次级背景 |
| `--c-card` | `#FFFFFF` | `#3D3458` | 卡片表面 |
| `--c-primary` | `#FF8FAB` | `#FF9EBB` | 樱花粉强调色 |
| `--c-secondary` | `#C8B6E2` | `#9D8CC7` | 薰衣草紫辅助色 |
| `--c-text` | `#4A4458` | `#F2EDF9` | 正文文字 |

## 主要目录

```text
momos-atelier/
├── design-system/                 # 设计系统规范
├── public/                        # 图标与示例素材
├── src/
│   ├── components/                # 全站共享界面组件
│   ├── data/                      # 作品集与手帐内容
│   ├── features/                  # 委托、画廊、审阅、交付等功能
│   ├── router/                    # 页面路由
│   └── views/                     # 作品集、博客及介绍页面
├── e2e/                           # 浏览器端到端流程
└── .github/workflows/ci.yml       # 持续集成检查
```

## 静态站点部署

生产文件由 `npm run build` 生成在 `dist/`。部署到 Nginx 时，可将站点根目录指向该目录，并为单页路由回退到 `index.html`：

```nginx
server {
    listen 80;
    server_name example.com;
    root /var/www/momos-atelier;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /assets/ {
        expires 30d;
        add_header Cache-Control "public, immutable";
    }
}
```

## 开源协议

本项目采用 [MIT 协议](LICENSE)。
