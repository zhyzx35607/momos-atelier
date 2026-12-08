# 饿饿的云端画室

饿饿的云端画室是一个以插画创作为主题的 Vue 3 单页应用，包含作品集、手帐和创作者工作台。创作者可以整理委托项目、制作分项报价、审阅作品修改意见，并准备可供客户查看的作品画廊。

## 功能亮点

- **作品集与手帐**：浏览插画作品和分类，阅读画室文章；支持白昼与梦境夜主题，并尊重系统的减少动态效果设置。
- **委托与项目管理**：客户可填写委托需求，工作台可查看客户资料、需求和项目进度。
- **分项报价单**：在委托项目中逐项填写工作内容、数量和单价，设置折扣、定金与备注，即时查看总额和尾款。附有“樱花旅人”示例委托，可直接体验完整流程。草稿保存在本机；确认生成的中文报价单会按版本留存，可打印或通过浏览器另存为 PDF。后续调整并生成新版本不会覆盖已生成的报价。
- **客户画廊与选片**：为项目准备画廊，客户可勾选作品、保存草稿、填写备注并提交选片；创作者可以查看提交记录、定位作品并打印或下载清单。
- **审阅与交付**：比较作品版本；客户可在画廊的作品版本图上点选位置提交修改意见，创作者可回复并标记处理，双方可按版本查看意见。整理交付文件并生成可下载的客户画廊。
- **作品预览工具**：上传作品，调整尺寸、格式和水印，预览并导出。

## 安装与运行

需要 Node.js 22 和 npm。在仓库根目录执行下面的命令即可安装依赖并启动开发服务器：

```bash
npm ci
npm run dev
```

打开终端显示的本地地址即可使用。要验证代码并构建部署文件，可运行：

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## 使用委托报价

打开“委托工作台”，在项目卡片中选择分项报价。根据委托内容填写草图、上色、背景或其他工作项目，并设置数量、单价、折扣和定金；汇总会即时显示小计、总额、定金及应付尾款。保存草稿后仍可继续编辑。确认报价时生成一个带版本号的报价单，可打印或在浏览器打印对话框中选择“另存为 PDF”。修改草稿后再次确认会新增版本，先前版本仍保留原有金额和备注。

## 针对性检查

```bash
# 运行全部浏览器端到端检查
npm run test:e2e

# 检查委托估价、需求提交和工作台收件流程
npm run smoke:commission-builder

# 检查分项报价、打印 PDF 与不可变报价版本
npm run smoke:commission-quotes

# 检查作品修改意见的版本固定行为
npm run smoke:artwork-revisions

# 检查客户选片、草稿、提交历史及艺术家导出与定位
npx playwright test e2e/client-shortlists.spec.js --project=desktop-chromium

# 检查客户落点批注、创作者回复与处理、版本归属及重启后数据保持
npm run smoke:image-feedback
# 查看冒烟检查的简体中文命令说明
npm run smoke:image-feedback -- --help
node scripts/smoke-artwork-version-compare.mjs
node scripts/smoke-delivery-gallery.mjs --help
```

## 本地数据说明

这是一个静态单页应用。委托项目、报价草稿及版本、画廊和选片资料保存在当前浏览器的本地存储中。该浏览器中的创作者可以打开打印版并使用浏览器另存为 PDF；本地数据不会自动同步到其他浏览器或设备。项目可以复用同一浏览器中的委托与客户资料，应用不提供支付、合同签署或跨设备同步服务。

## 设计系统

颜色、字体、间距和组件规范见 [`design-system/MASTER.md`](design-system/MASTER.md)。主要主题令牌如下：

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
│   ├── features/                  # 委托、报价、画廊、审阅和交付功能
│   ├── router/                    # 页面路由
│   └── views/                     # 作品集、博客及介绍页面
├── e2e/                           # 浏览器端到端检查
└── .github/workflows/ci.yml       # 持续集成与部署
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
