<script setup>
// 顶部导航：胶囊造型 + 昼夜主题切换 + 移动端抽屉
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

const route = useRoute()
const menuOpen = ref(false)
const theme = ref('day')

const LINKS = [
  { to: '/', label: '首页', jp: 'ホーム' },
  { to: '/works', label: '作品集', jp: '作品' },
  { to: '/blog', label: '手帐博客', jp: '日記' },
  { to: '/about', label: '关于饿饿', jp: '私について' },
]

function applyTheme(t) {
  theme.value = t
  document.documentElement.dataset.theme = t
  try {
    localStorage.setItem('momo-theme', t)
  } catch {}
}

function toggleTheme(e) {
  const next = theme.value === 'day' ? 'night' : 'day'
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduced || !e) {
    applyTheme(next)
    return
  }
  // 颜料泼洒：新主题色从按钮处泼开、吞没整个屏幕
  const rect = e.currentTarget.getBoundingClientRect()
  const cx = rect.left + rect.width / 2
  const cy = rect.top + rect.height / 2
  const splash = document.createElement('div')
  splash.style.cssText = `position:fixed;inset:0;z-index:9999;pointer-events:none;
    background:${next === 'night' ? '#2b2440' : '#fff5f7'};
    clip-path:circle(0px at ${cx}px ${cy}px);`
  document.body.appendChild(splash)
  const anim = splash.animate(
    [
      { clipPath: `circle(0px at ${cx}px ${cy}px)` },
      { clipPath: `circle(160% at ${cx}px ${cy}px)` },
    ],
    { duration: 700, easing: 'cubic-bezier(.6,0,.3,1)', fill: 'forwards' }
  )
  setTimeout(() => applyTheme(next), 320)
  anim.onfinish = () => splash.remove()
}

onMounted(() => {
  let saved = 'day'
  try {
    saved =
      localStorage.getItem('momo-theme') ||
      (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'day')
  } catch {}
  applyTheme(saved)
  window.addEventListener('keydown', onKeydown)
})

// Esc 关闭移动端抽屉菜单
function onKeydown(e) {
  if (e.key === 'Escape') menuOpen.value = false
}

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <header class="nav-wrap">
    <nav class="nav container" aria-label="主导航">
      <RouterLink to="/" class="logo" aria-label="回到首页">
        <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
          <path
            fill="currentColor"
            d="M12 1c1 6.5 4.5 10 12 11-7.5 1-11 4.5-12 11-1-6.5-4.5-10-12-11C7.5 11 11 7.5 12 1z"
          />
        </svg>
        <span class="logo-text">饿饿的画室</span>
        <span class="logo-jp">モモのアトリエ</span>
      </RouterLink>

      <ul class="links" :class="{ open: menuOpen }">
        <li v-for="l in LINKS" :key="l.to">
          <RouterLink
            :to="l.to"
            class="link"
            :class="{ active: route.path === l.to || (l.to !== '/' && route.path.startsWith(l.to)) }"
            @click="menuOpen = false"
          >
            <span>{{ l.label }}</span>
            <small>{{ l.jp }}</small>
          </RouterLink>
        </li>
      </ul>

      <div class="actions">
        <button
          class="theme-btn"
          :aria-label="theme === 'day' ? '切换到梦境夜模式' : '切换到白昼模式'"
          @click="toggleTheme($event)"
        >
          <!-- 太阳 / 月亮 SVG -->
          <svg v-if="theme === 'day'" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <circle cx="12" cy="12" r="5" fill="currentColor" />
            <g stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.5 4.5l2 2M17.5 17.5l2 2M19.5 4.5l-2 2M6.5 17.5l-2 2" />
            </g>
          </svg>
          <svg v-else viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path
              fill="currentColor"
              d="M20 13.5A8.5 8.5 0 0 1 10.5 4 8.5 8.5 0 1 0 20 13.5z"
            />
            <path fill="currentColor" d="M17 3l.7 1.8L19.5 5.5l-1.8.7L17 8l-.7-1.8-1.8-.7 1.8-.7z" />
          </svg>
        </button>

        <button
          class="burger"
          :class="{ open: menuOpen }"
          :aria-label="menuOpen ? '关闭菜单' : '打开菜单'"
          :aria-expanded="menuOpen"
          @click="menuOpen = !menuOpen"
        >
          <span></span><span></span><span></span>
        </button>
      </div>
    </nav>
  </header>
</template>

<style scoped>
.nav-wrap {
  position: sticky;
  top: 14px;
  z-index: 50;
  padding: 0 12px;
}
.nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  background: color-mix(in srgb, var(--c-card) 82%, transparent);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border-radius: 999px;
  padding: 10px 14px 10px 22px;
  box-shadow: var(--shadow-clay);
  border: 2px solid color-mix(in srgb, var(--c-primary) 22%, transparent);
}
.logo {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--c-primary-deep);
  cursor: pointer;
}
.logo-text {
  font-family: var(--font-heading-cn);
  font-size: 1.15rem;
  color: var(--c-text);
}
.logo-jp {
  font-size: 0.65rem;
  color: var(--c-muted);
  letter-spacing: 0.1em;
}
.links {
  display: flex;
  list-style: none;
  gap: 4px;
}
.link {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 6px 16px;
  border-radius: 999px;
  font-weight: 700;
  font-size: 0.95rem;
  cursor: pointer;
  transition: background 0.25s ease, color 0.25s ease, transform 0.25s var(--spring);
}
.link small {
  font-size: 0.6rem;
  color: var(--c-muted);
  letter-spacing: 0.15em;
  line-height: 1;
}
.link:hover {
  background: var(--c-primary-soft);
  transform: translateY(-2px);
}
.link.active {
  background: var(--c-primary);
  color: #fff;
}
.link.active small {
  color: rgba(255, 255, 255, 0.85);
}
.actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.theme-btn {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  background: var(--c-secondary-soft);
  color: var(--c-text);
  cursor: pointer;
  transition: transform 0.3s var(--spring), background 0.3s ease;
}
.theme-btn:hover {
  transform: rotate(20deg) scale(1.1);
  background: var(--c-secondary);
}
.burger {
  display: none;
  flex-direction: column;
  justify-content: center;
  gap: 5px;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  background: var(--c-secondary-soft);
  align-items: center;
  cursor: pointer;
}
.burger span {
  display: block;
  width: 18px;
  height: 2.5px;
  border-radius: 2px;
  background: var(--c-text);
  transition: transform 0.3s var(--spring), opacity 0.2s;
}
.burger.open span:nth-child(1) {
  transform: translateY(7.5px) rotate(45deg);
}
.burger.open span:nth-child(2) {
  opacity: 0;
}
.burger.open span:nth-child(3) {
  transform: translateY(-7.5px) rotate(-45deg);
}

@media (max-width: 720px) {
  .links {
    position: absolute;
    top: calc(100% + 10px);
    left: 12px;
    right: 12px;
    flex-direction: column;
    background: var(--c-card);
    border-radius: var(--radius-card);
    box-shadow: var(--shadow-clay-hover);
    padding: 12px;
    opacity: 0;
    transform: translateY(-12px) scale(0.98);
    pointer-events: none;
    transition: opacity 0.25s ease, transform 0.3s var(--spring);
  }
  .links.open {
    opacity: 1;
    transform: none;
    pointer-events: auto;
  }
  .link {
    flex-direction: row;
    justify-content: space-between;
    padding: 12px 18px;
  }
  .burger {
    display: flex;
  }
  .logo-jp {
    display: none;
  }
}
</style>
