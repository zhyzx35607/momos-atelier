<script setup>
// 翻页穿越：滚动 scrub 驱动一整页"手帐纸"绕顶边 3D 掀起翻走，露出下一幕
// 性能设计：只动 transform / opacity（合成层），不缩放位图、不重绘内容
import { onMounted, onBeforeUnmount, ref, computed } from 'vue'
import WorkArt from './WorkArt.vue'

const props = defineProps({
  palette: { type: Array, required: true },
  pageNo: { type: String, default: '第一页' },
  title: { type: String, default: '' },
  nextHint: { type: String, default: '下一幕' },
  behindBg: { type: String, default: 'var(--c-bg-soft)' },
  behindColor: { type: String, default: 'var(--c-text)' },
})

const wrapRef = ref(null)
const p = ref(0)
let ticking = false
const reduced =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

function update() {
  ticking = false
  const el = wrapRef.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  const total = rect.height - window.innerHeight
  const np = total > 0 ? Math.min(Math.max(-rect.top / total, 0), 1) : 1
  // 数值变化足够大才更新，避免无谓渲染
  if (Math.abs(np - p.value) > 0.0015 || np === 0 || np === 1) p.value = np
}

function onScroll() {
  if (!ticking) {
    ticking = true
    requestAnimationFrame(update)
  }
}

onMounted(() => {
  update()
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onScroll)
})
onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('resize', onScroll)
})

// 页面掀起：0 → -162deg，带一点点回弹感的缓动
const pageStyle = computed(() => {
  const e = p.value < 0.5 ? 2 * p.value * p.value : 1 - Math.pow(-2 * p.value + 2, 2) / 2
  return { transform: `rotateX(${(-162 * e).toFixed(2)}deg)` }
})
// 纸背面的阴影随角度变化（opacity-only）
const shadeStyle = computed(() => ({
  opacity: (0.45 * Math.sin(Math.PI * Math.min(p.value * 1.15, 1))).toFixed(3),
}))
// 底下的下一幕：从略小略暗恢复到正常（transform + opacity）
const behindStyle = computed(() => ({
  transform: `scale(${(0.94 + 0.06 * p.value).toFixed(4)})`,
  opacity: 0.35 + 0.65 * p.value,
}))
// 页面文字提示先退场
const hintStyle = computed(() => ({
  opacity: Math.max(0, 1 - p.value * 3.2),
  transform: `translateY(${p.value * 46}px)`,
}))
</script>

<template>
  <div ref="wrapRef" class="pt-wrap" :class="{ static: reduced }">
    <div class="pt-sticky">
      <!-- 下一幕预告（被翻开的纸下面） -->
      <div
        class="pt-behind"
        :style="[behindStyle, { background: behindBg, color: behindColor }]"
      >
        <span class="behind-jp">つづき</span>
        <strong class="behind-title">{{ nextHint }}</strong>
        <span class="behind-dots" aria-hidden="true"><i></i><i></i><i></i></span>
      </div>

      <!-- 被翻起的手帐页 -->
      <div class="pt-page" :style="pageStyle">
        <div class="page-paper">
          <span class="spiral" aria-hidden="true">
            <i v-for="n in 8" :key="n"></i>
          </span>
          <p class="page-hint" :style="hintStyle">再往下滚，翻页 →</p>
          <div class="page-art">
            <WorkArt :palette="palette" :seed="77" />
          </div>
          <p class="page-caption">
            <span class="no">{{ pageNo }}</span>
            <strong>{{ title }}</strong>
          </p>
          <span class="tape" aria-hidden="true"></span>
        </div>
        <div class="page-shade" :style="shadeStyle"></div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pt-wrap {
  position: relative;
  height: 240vh;
  z-index: 3;
}
.pt-wrap.static {
  height: auto;
}
.pt-sticky {
  position: sticky;
  top: 0;
  height: 100vh;
  overflow: hidden;
  perspective: 1500px;
  perspective-origin: 50% 0%;
  display: grid;
  place-items: center;
}
.pt-wrap.static .pt-sticky {
  position: relative;
  height: auto;
  padding: 60px 0;
  perspective: none;
}

/* 下一幕预告层 */
.pt-behind {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  background: var(--c-bg-soft);
  will-change: transform, opacity;
}
.behind-jp {
  font-size: 0.85rem;
  letter-spacing: 0.5em;
  color: var(--c-primary);
}
.behind-title {
  font-family: var(--font-heading-cn);
  font-size: clamp(1.8rem, 4.5vw, 3rem);
}
.behind-dots {
  display: flex;
  gap: 10px;
}
.behind-dots i {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--c-primary);
  opacity: 0.4;
}

/* 被翻起的页 */
.pt-page {
  position: absolute;
  inset: 0;
  transform-origin: top center;
  will-change: transform;
  backface-visibility: hidden;
}
.page-paper {
  position: absolute;
  inset: 0;
  background:
    repeating-linear-gradient(transparent 0 34px, rgba(74, 68, 88, 0.07) 34px 35px),
    #fff9f0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 22px;
  box-shadow: 0 -18px 50px rgba(74, 68, 88, 0.18);
}
.spiral {
  position: absolute;
  left: 18px;
  top: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-evenly;
}
.spiral i {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 3px solid var(--c-secondary);
  background: var(--c-bg);
}
.page-hint {
  font-size: 0.85rem;
  letter-spacing: 0.35em;
  color: var(--c-muted);
}
.page-art {
  width: min(44vw, 480px);
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 14px 34px rgba(74, 68, 88, 0.2);
  transform: rotate(-1.5deg);
}
.page-caption {
  display: flex;
  align-items: baseline;
  gap: 14px;
}
.page-caption .no {
  font-family: var(--font-heading);
  font-size: 0.8rem;
  color: #fff;
  background: var(--c-secondary);
  padding: 2px 14px;
  border-radius: 999px;
}
.page-caption strong {
  font-family: var(--font-heading-cn);
  font-size: 1.4rem;
}
.tape {
  position: absolute;
  top: 26px;
  right: 12%;
  width: 90px;
  height: 26px;
  background: var(--c-sky);
  opacity: 0.8;
  transform: rotate(6deg);
  border-radius: 3px;
}
.page-shade {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(30, 24, 48, 0.9), rgba(30, 24, 48, 0.4));
  pointer-events: none;
}
@media (max-width: 720px) {
  .page-art {
    width: 72vw;
  }
  .spiral {
    left: 8px;
  }
}
</style>
