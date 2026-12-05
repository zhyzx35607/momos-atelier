# 饿饿的云端画室 · Momo's Atelier

> **二次元插画师个人作品集与手帐博客（Vue 3 + Vite + Claymorphism）**
> *An interactive kawaii-pastel portfolio & visual-diary blog built with Vue 3, Vite, and scroll-driven storytelling.*

---

## ✨ 视觉与交互亮点 / Highlights

### 中文
- **长卷滚动叙事首页**：天空 → 穿过云层 → 空中画廊 → 梦境之海 → 海底画室，伴随 **3D 翻页穿越转场** 与随滚动绘制的 **描线画笔**。
- **可交互梦境之海（`SeaRipple.vue`）**：基于高度场的水波模拟，支持鼠标划过泛起涟漪、静置自动落雨滴与离屏休眠。
- **Artwork Review**：上传 WIP 图像，在准确位置放置可编辑批注，标记已处理，并导出/导入包含图像的便携审阅包与可打印审阅单。数据保存在当前设备；分享需要手动传送导出的文件，不会生成托管的公开链接。
- **颜料泼洒昼夜主题切换**：白昼（Sakura Pastel）与梦境夜（Dreamy Night）双主题，切换时通过 Web Animations + `clip-path` 从按钮处泼墨扩散，`localStorage` 持久化记忆。
- **拍立得作品画廊（`WorksView.vue`）**：多标签过滤（原创 / 同人 / 场景 / 少女 / 猫咪）、3D 视差倾斜卡片与程序化 SVG 插画占位引擎（`WorkArt.vue`）。
- **全站微交互与无障碍**：Canvas 樱花飘落、光标星尘轨迹、逐字弹簧弹入（`StaggerText.vue`），全面遵守 `prefers-reduced-motion` 并响应式适配至 `375px`。

### English
- **Scroll-Driven Long-Scroll Narrative**: Sky → Cloud Layers → Floating Gallery → Dream Sea → Underwater Atelier with 3D page-turn transitions and a scroll-synced pen trail.
- **Interactive Dream Sea**: Real-time height-field water ripple simulation responding to pointer movement, idle raindrops, and offscreen sleep optimization.
- **Artwork Review**: Upload a work in progress, pin editable notes to exact image areas, track addressed requests, and export/import a portable bundle or printable review sheet. Boards stay on this device; sharing means manually sending the exported file, with no hosted public link.
- **Paint-Splash Theme Switcher**: Seamless Day (Sakura Pastel) / Night (Dreamy Indigo) toggle using Web Animations & `clip-path`, persisted in `localStorage`.
- **Polaroid Gallery & Journal Blog**: Tag-based portfolio filtering, 3D tilt cards, procedural SVG artwork placeholders, and a notebook-lined blog with timeline & gear inventory.
- **Accessible Motion**: All animations respect `prefers-reduced-motion` and scale cleanly down to `375px` viewports.

---

## 🎨 设计系统令牌 / Design System Tokens

完整规范见 [`design-system/MASTER.md`](design-system/MASTER.md)（Claymorphism + Kawaii Pastel）。

| Token | Day (白昼主题) | Night (梦境夜) | Role |
| --- | --- | --- | --- |
| `--c-bg` | `#FFF5F7` | `#2B2440` | Primary Canvas Background |
| `--c-bg-soft` | `#F4F1FA` | `#342C4D` | Secondary Surface / Footer |
| `--c-card` | `#FFFFFF` | `#3D3458` | Claymorphic Card Surface |
| `--c-primary` | `#FF8FAB` | `#FF9EBB` | Sakura Pink Accent |
| `--c-secondary` | `#C8B6E2` | `#9D8CC7` | Lavender Secondary Accent |
| `--c-text` | `#4A4458` | `#F2EDF9` | High-Contrast Body Text |

---

## 🚀 快速开始 / Quick Start

```bash
# 安装依赖 / Install dependencies
npm install

# 本地开发 / Start dev server (http://localhost:5173)
npm run dev

# 代码规范检查 / Run ESLint
npm run lint

# 生产构建 / Build for production (dist/)
npm run build
npm run preview

# Focused artwork review checks
npm run smoke:artwork-revisions

# End-to-end commission pricing, submission, download, and inbox check
npm run smoke:commission-builder
```

## 🖌️ 委托需求与估价 / Commission briefs and estimates

- Choose **Commission** to build a brief, see the live estimate, and download a Markdown copy.
- Follow the **Artist workspace · Commission inbox** link to edit public prices and review submissions as New, Discussing, or Accepted.
- Prices, settings, and briefs stay in the current browser's local storage. An estimate is a discussion aid; it becomes a quote only after the artist reviews the request and sends one.

Pricing setup → client submission → owner review works as a complete local demo without a payment provider or server account.

---

## 📁 目录结构 / Project Structure

```text
momos-atelier/
├── design-system/MASTER.md     # Claymorphism + Kawaii Pastel 设计系统文档
├── public/                     # 静态图标与 favicon
├── src/
│   ├── components/             # NavBar / PolaroidCard / WorkArt / SeaRipple / SakuraFall / PageTurn 等
│   ├── data/                   # works.js（作品集数据）与 posts.js（手帐博客数据）
│   ├── directives/             # v-reveal（滚动入场）与 v-parallax（多层视差）
│   ├── router/index.js         # Vue Router（history 模式 + 动态页面 meta）
│   └── views/                  # HomeView / WorksView / BlogView / BlogDetailView / AboutView
├── .github/workflows/ci.yml    # GitHub Actions (ESLint + Vite build)
├── eslint.config.js
└── vite.config.js
```

---

## 🌐 Nginx 部署示例 / Deployment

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

---

## 📄 开源协议 / License

[MIT License](LICENSE)
