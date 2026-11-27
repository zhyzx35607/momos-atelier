<script setup>
// 描线画笔：一条贯穿整幅"长画"的波浪线，随滚动进度被现场画出
// 笔尖是一颗小星星，走到哪画到哪
import { onMounted, onBeforeUnmount, ref } from 'vue'

const pathRef = ref(null)
const progress = ref(0)
const nib = ref({ x: 50, y: 0 })
let pathLen = 0
let ticking = false

const D =
  'M50 0 C 20 6, 80 12, 50 18 C 20 24, 78 30, 52 36 C 24 42, 76 48, 50 54 C 24 60, 74 66, 52 72 C 28 78, 72 84, 50 90 C 34 94, 46 97, 50 100'

function update() {
  ticking = false
  const parent = pathRef.value?.closest('.painting')
  if (!parent) return
  const rect = parent.getBoundingClientRect()
  const total = rect.height - window.innerHeight
  const np = total > 0 ? Math.min(Math.max(-rect.top / total, 0), 1) : 1
  // 变化足够大才触发更新，减少重绘
  if (Math.abs(np - progress.value) < 0.0012 && np !== 0 && np !== 1) return
  progress.value = np
  if (pathRef.value && pathLen) {
    const pt = pathRef.value.getPointAtLength(pathLen * np)
    nib.value = { x: pt.x, y: pt.y }
  }
}

function onScroll() {
  if (!ticking) {
    ticking = true
    requestAnimationFrame(update)
  }
}

onMounted(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    progress.value = 1
    return
  }
  pathLen = pathRef.value.getTotalLength()
  update()
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onScroll)
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('resize', onScroll)
})
</script>

<template>
  <div class="pen-trail" aria-hidden="true">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none">
      <!-- 底稿虚线（未画到的部分） -->
      <path :d="D" class="draft" vector-effect="non-scaling-stroke" />
      <!-- 已画出的实线 -->
      <path
        ref="pathRef"
        :d="D"
        class="drawn"
        vector-effect="non-scaling-stroke"
        :style="{
          strokeDasharray: pathLen || 1,
          strokeDashoffset: pathLen ? pathLen * (1 - progress) : 0,
        }"
      />
    </svg>
    <svg
      class="nib"
      :style="{ left: nib.x + '%', top: nib.y + '%' }"
      viewBox="0 0 24 24"
    >
      <path
        fill="currentColor"
        d="M12 1c1 6.5 4.5 10 12 11-7.5 1-11 4.5-12 11-1-6.5-4.5-10-12-11C7.5 11 11 7.5 12 1z"
      />
    </svg>
  </div>
</template>

<style scoped>
.pen-trail {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 1;
}
.pen-trail > svg:first-child {
  width: 100%;
  height: 100%;
  display: block;
}
.draft {
  fill: none;
  stroke: var(--c-primary);
  stroke-opacity: 0.18;
  stroke-width: 2.5;
  stroke-dasharray: 1 6;
  stroke-linecap: round;
}
.drawn {
  fill: none;
  stroke: var(--c-primary-deep);
  stroke-width: 3;
  stroke-linecap: round;
}
.nib {
  position: absolute;
  width: 22px;
  height: 22px;
  color: var(--c-primary-deep);
  transform: translate(-50%, -50%);
  filter: drop-shadow(0 0 6px rgba(255, 143, 171, 0.9));
  animation: nib-pulse 1.6s ease-in-out infinite;
}
@keyframes nib-pulse {
  0%, 100% { scale: 1; opacity: 1; }
  50% { scale: 1.35; opacity: 0.75; }
}
@media (max-width: 720px) {
  .pen-trail {
    opacity: 0.5;
  }
}
</style>
