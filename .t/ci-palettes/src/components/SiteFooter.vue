<script setup>
import { tr } from '../i18n.js'

// Footer links and copyright
const SNS = [
  {
    name: 'Bilibili',
    href: 'https://space.bilibili.com',
    icon: 'M17 4H7a4 4 0 0 0-4 4v7a4 4 0 0 0 4 4h10a4 4 0 0 0 4-4V8a4 4 0 0 0-4-4zM8 9.5c.8 0 1.5.9 1.5 2s-.7 2-1.5 2-1.5-.9-1.5-2 .7-2 1.5-2zm8 0c.8 0 1.5.9 1.5 2s-.7 2-1.5 2-1.5-.9-1.5-2 .7-2 1.5-2z',
  },
  {
    name: 'X / Twitter',
    href: 'https://x.com',
    icon: 'M4 3l7.2 9.3L4.4 21h2.5l5.5-7 5.5 7H20l-7.4-9.6L19.3 3h-2.5l-5 6.4L7 3z',
  },
  {
    name: 'Pixiv',
    href: 'https://www.pixiv.net',
    icon: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1 5h4.5a3.5 3.5 0 0 1 0 7H13v3h-2zm2 2v3h2.3a1.5 1.5 0 0 0 0-3z',
  },
  {
    name: 'Email',
    href: 'mailto:momo@example.com',
    icon: 'M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm9 7.2L4.2 7v10.8h15.6V7z',
  },
]
</script>

<template>
  <footer class="footer">
    <div class="container footer-inner">
      <div class="brand">
        <span class="brand-name">{{ tr('饿饿的云端画室', 'Momo’s Atelier', 'モモのアトリエ') }}</span>
        <span class="brand-jp">モモのくもアトリエ</span>
        <p class="brand-desc">{{ tr('用画笔收集世界上所有温柔的颜色。', 'Collecting the world’s gentlest colors, one brushstroke at a time.', '筆を重ねて、世界のやさしい色を集めています。') }}</p>
      </div>

      <nav class="sns" :aria-label="tr('社交媒体链接', 'Social media links', 'ソーシャルリンク')">
        <a
          v-for="s in SNS"
          :key="s.name"
          :href="s.href"
          target="_blank"
          rel="noopener noreferrer"
          class="sns-btn"
          :aria-label="s.name"
          :title="s.name"
        >
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path fill="currentColor" :d="s.icon" />
          </svg>
        </a>
      </nav>

      <p class="copy">© 2026 Momo · {{ tr('用', 'Drawn with', '描いた') }} <span class="heart">♥</span> {{ tr('与樱花绘制 · 本站插画均为原创程序绘制', 'and sakura. Every illustration is original procedural art.', 'と桜で · イラストはすべてオリジナルのプログラム作品です。') }}</p>
    </div>
  </footer>
</template>

<style scoped>
.footer {
  margin-top: 96px;
  padding: 56px 0 40px;
  background: var(--c-bg-soft);
  border-radius: 48px 48px 0 0;
  position: relative;
}
.footer::before {
  /* 顶部波浪花边 */
  content: '';
  position: absolute;
  top: -22px;
  left: 0;
  right: 0;
  height: 24px;
  background: radial-gradient(circle at 12px 22px, var(--c-bg-soft) 12px, transparent 13px);
  background-size: 32px 24px;
  background-repeat: repeat-x;
}
.footer-inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20px;
  text-align: center;
}
.brand-name {
  font-family: var(--font-heading-cn);
  font-size: 1.4rem;
}
.brand-jp {
  display: block;
  font-size: 0.7rem;
  letter-spacing: 0.4em;
  color: var(--c-primary);
  margin-top: 2px;
}
.brand-desc {
  color: var(--c-muted);
  font-size: 0.9rem;
  margin-top: 8px;
}
.sns {
  display: flex;
  gap: 12px;
}
.sns-btn {
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  border-radius: 50%;
  background: var(--c-card);
  color: var(--c-primary-deep);
  box-shadow: var(--shadow-clay);
  cursor: pointer;
  transition: transform 0.3s var(--spring), background 0.25s ease, color 0.25s ease;
}
.sns-btn:hover {
  transform: translateY(-4px) rotate(-8deg);
  background: var(--c-primary);
  color: #fff;
}
.copy {
  font-size: 0.8rem;
  color: var(--c-muted);
}
.heart {
  color: var(--c-primary-deep);
}
</style>
