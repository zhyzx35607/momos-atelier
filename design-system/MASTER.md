# 设计系统 · 饿饿 Momo 的云端画室（MASTER）

> 依据 ui-ux-pro-max-skill 的设计系统方法生成：产品类型 = Creative/Portfolio + 个人博客；
> 风格检索 = Claymorphism；字体检索 = Playful Creative（Fredoka + Nunito）。

## 风格定位
- **风格**：Claymorphism（粘土风）+ Kawaii pastel —— 玩具般柔软、圆润、Q 弹
- **关键词**：soft 3D, chunky, playful, bubbly, pastel, spring bounce
- **模式**：Hero-Centric + Storytelling（首屏大 Hero → 作品 → 博客 → 关于）

## 配色（樱花 pastel，基于 claymorphism pastel 指导自定）
| 角色 | 色值 | 变量 |
|---|---|---|
| 背景（奶油粉白） | `#FFF5F7` | `--c-bg` |
| 次背景（薰衣草雾白） | `#F4F1FA` | `--c-bg-soft` |
| 卡片 | `#FFFFFF` | `--c-card` |
| 主色（樱花粉） | `#FF8FAB` | `--c-primary` |
| 主色深（文字强调） | `#E5628C` | `--c-primary-deep` |
| 次色（薰衣草紫） | `#C8B6E2` | `--c-secondary` |
| 点缀（蜜桃） | `#FDBCB4` | `--c-peach` |
| 点缀（宝宝蓝） | `#A8D8EA` | `--c-sky` |
| 点缀（薄荷） | `#B8E6C8` | `--c-mint` |
| 正文 | `#4A4458` | `--c-text`（对奶油底对比度 ≥ 7:1 ✓） |
| 弱文字 | `#8B8496` | `--c-muted` |
| 梦境夜背景 | `#2B2440` | `--c-bg`（dark） |

## 字体
- 标题：`Fredoka`（英） + `ZCOOL KuaiLe`（中，站酷快乐体）
- 正文：`Nunito`（英） + 系统圆体回退（`PingFang SC` / `Microsoft YaHei`）
- Google Fonts：`Fredoka:wght@400..700` `Nunito:wght@400..800` `ZCOOL+KuaiLe`

## 形状与材质
- 圆角：卡片 24px / 按钮 999px 胶囊 / 外容器 32px
- 粘土双阴影：`inset -2px -2px 6px rgba(255,255,255,.9)` + 柔和外阴影（粉色系 0.18 透明度）
- 厚描边：涂鸦元素 3px 实线（`--c-text` 低透明度）

## 动效
- 弹簧回弹曲线：`cubic-bezier(0.34, 1.56, 0.64, 1)`
- 过渡时长 150–300ms；hover 浮起 translateY(-4~6px)
- 全站樱花花瓣飘落（canvas）、鼠标星星轨迹、视差漂浮装饰
- 路由切换：星星擦除过渡
- 滚动入场：IntersectionObserver 弹入
- 必须遵守 `prefers-reduced-motion`：关闭花瓣/轨迹/弹入

## 反模式（Avoid）
- 不用企业模板感布局、不用霓虹色、不用刺眼快速动画、不滥用紫粉 AI 渐变

## 交付清单
- [x] 图标全部内联 SVG，不用 emoji 当图标
- [x] 可点元素 cursor-pointer + 可见 focus 态
- [x] hover 150–300ms 平滑过渡
- [x] 文字对比度 ≥ 4.5:1
- [x] prefers-reduced-motion 降级
- [x] 响应式 375 / 768 / 1024 / 1440
