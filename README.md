# 饿饿的云端画室

饿饿的云端画室是一个以插画创作为主题的 Vue 3 单页应用，提供作品集、手帐和创作者工作台。创作者可以整理委托项目、制作分项报价、审阅修改意见，并准备可供客户查看的作品画廊。

## 功能亮点

- **作品集与手帐**：浏览插画作品和分类，阅读画室文章；支持白昼与梦境夜主题，并尊重系统的减少动态效果设置。
- **可打印选图册**：从作品列表或委托项目挑选多张作品，拖动调整次序，为每张作品填写标题与备注。可选每页四张或九张、完整显示或裁切铺满；项目名和可选署名会一起打印。预览后可用浏览器打印或另存为 PDF，原作品文件保持不变。
- **委托与项目管理**：客户可填写委托需求，工作台可查看客户资料、需求和项目进度。
- **分项报价单**：在委托项目中逐项填写工作内容、数量和单价，设置折扣、定金与备注，即时查看总额和尾款。附有“樱花旅人”示例委托，可直接体验完整流程。草稿保存在本机；确认生成的中文报价单会按版本留存，可打印或通过浏览器另存为 PDF。后续调整并生成新版本不会覆盖已生成的报价。
- **客户画廊与选片**：为项目准备画廊，客户可勾选作品、保存草稿、填写备注并提交选片；创作者可以查看提交记录、定位作品并打印或下载清单。
- **审阅与交付**：比较作品版本、按画面位置记录修改意见，整理交付文件并生成可下载的客户画廊。
- **作品预览工具**：上传作品，调整尺寸、格式和水印，预览并导出。

## 安装与运行

需要 Node.js 22 和 npm。在仓库根目录运行下面这一条命令即可安装依赖并启动开发服务器：

```bash
npm ci && npm run dev
```

打开终端显示的本地地址即可使用。常用检查命令如下：

```bash
npm run lint       # ESLint
npm run typecheck  # Vue / TypeScript 类型检查
npm test           # Vitest
npm run build      # 生产构建
```

运行浏览器端到端检查前，先安装 Chromium：

```bash
npx playwright install chromium
npm run test:e2e
```

## 制作并打印委托报价

1. 打开“委托工作台”，点击“添加‘樱花旅人’原创示例委托”，在项目列表中打开分项报价。
2. 按委托内容添加草图、上色、背景或附加修改等项目，填写数量和单价；再设置折扣、定金和备注。编辑器会即时显示小计、折后总额、定金与应付尾款。
3. 点击保存草稿可在当前浏览器稍后继续编辑。确认报价会生成带版本号的中文报价单；选择打印后，可在浏览器打印对话框中打印或另存为 PDF。
4. 如需调整已生成的报价，返回编辑器修改内容并再次确认。系统会保留先前版本，可分别查看和打印。

应用复用委托项目中的客户和需求资料，不要求客户注册或新增授权流程。应用不连接支付网关，也不提供合同签署服务。

## 批量导出作品预览图

在“作品集”勾选要分享的作品，或在委托的交付编辑页勾选项目图片，然后点击“导出预览图”。输入署名，选择画面四角之一、透明度、最长边像素数和 PNG 或 JPEG。右侧画布会实时显示所选代表作品；确认后下载 ZIP，每张图片都会保留“预览”文件名标记。PNG 保留原来的透明区域，JPEG 自动铺白底，输出尺寸按原比例缩小且不会超过所设最长边。

导出的预览是独立下载文件，原稿保持不变。委托入口继续使用现有项目文件与客户选片流程，预览导出不会更改客户已勾选的交付作品。详见[批量预览图使用说明](docs/watermarked-previews.md)。

## 制作可打印选图册

在“作品”页面勾选要给客户挑选的作品，点击“制作选图册”；也可以从委托项目卡片点击“制作选图册”，自动带入项目名称。进入后可通过“添加本地图片”补充作品，拖动卡片或使用上下箭头调整顺序，编辑选图册标题、作品标题与备注，并填写可选的创作者署名。可选择每页四张或九张，以及“完整显示”或“裁切铺满”。预览中的编号会按排序连续排列，并跨页延续。确认后点击“打印 / 另存为 PDF”，在浏览器对话框中选择打印机或“另存为 PDF”。选图册只读取原图，不会修改或覆盖作品文件。

更多操作说明见[选图册使用帮助](docs/contact-sheets.md)。

## 针对性检查

```bash
npm run smoke:commission-builder  # 委托需求提交与工作台流程
npm run smoke:commission-quotes   # 分项报价、PDF 打印与历史版本
npm run smoke:artwork-revisions   # 作品修改意见的版本固定行为
npm run smoke:image-feedback     # 点位批注、回复处理、版本归属与重启后保留
npm run smoke:image-feedback -- --help
npm run smoke:positioned-feedback # 定位修改意见、版本对比和客户画廊

# 检查委托估价、需求提交和工作台收件流程
npm run smoke:commission-builder

# 检查分项报价、打印 PDF 与不可变报价版本
npm run smoke:commission-quotes

# 检查选图册入口、排序、分页、PDF 与原图保持不变
npm run smoke:contact-sheets

# 检查作品修改意见的版本固定行为
npm run smoke:artwork-revisions

# 检查客户选片、草稿、提交历史及艺术家导出与定位
npx playwright test e2e/client-shortlists.spec.js --project=desktop-chromium

# 检查定位修改意见、作品版本对比和客户画廊
npm run smoke:positioned-feedback
node scripts/smoke-artwork-version-compare.mjs
node scripts/smoke-delivery-gallery.mjs --help
```

GitHub Actions 的 CI 会执行 `npm ci`、`npm run lint`、`npm run typecheck`、`npm test`、浏览器端检查和 `npm run build`。

## 本地数据说明

这是一个静态单页应用。委托项目、报价草稿与版本、画廊和选片资料保存在当前浏览器的本地存储中，不会自动同步到其他浏览器或设备。打印版可由创作者在浏览器中另存为 PDF。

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
│   ├── features/                  # 委托、报价、选图册、画廊、审阅和交付功能
│   ├── router/                    # 页面路由
│   └── views/                     # 作品集、博客及介绍页面
├── e2e/                           # 浏览器端到端检查
└── .github/workflows/ci.yml       # 持续集成与部署
```

## 静态站点部署

生产文件由 `npm run build` 生成在 `dist/`。部署到 Nginx 时，将站点根目录指向该目录，并为单页路由回退到 `index.html`：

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
