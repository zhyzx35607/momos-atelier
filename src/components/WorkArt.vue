<script setup>
// 程序化占位插画：根据 palette 生成柔和渐变 + 泡泡 + 大星星的抽象小画
// 后续替换真实作品时，直接给 <img> 即可，本组件仅作占位
import { computed } from 'vue'

const props = defineProps({
  palette: { type: Array, required: true },
  seed: { type: Number, default: 1 },
})

// 用 seed 做确定性伪随机，保证每次渲染一致
const rnd = (i) => {
  const x = Math.sin(props.seed * 127.1 + i * 311.7) * 43758.5453
  return x - Math.floor(x)
}

const bubbles = computed(() =>
  Array.from({ length: 6 }, (_, i) => ({
    cx: 20 + rnd(i) * 260,
    cy: 20 + rnd(i + 10) * 200,
    r: 12 + rnd(i + 20) * 34,
    color: props.palette[(i + 1) % props.palette.length],
    opacity: 0.45 + rnd(i + 30) * 0.35,
  }))
)
const star = computed(() => ({
  cx: 60 + rnd(99) * 180,
  cy: 50 + rnd(88) * 120,
}))
const gid = `g${props.seed}${Math.round(rnd(7) * 1e4)}`
</script>

<template>
  <svg viewBox="0 0 300 240" class="work-art" aria-hidden="true">
    <defs>
      <linearGradient :id="gid" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" :stop-color="palette[0]" />
        <stop offset="1" :stop-color="palette[2] || palette[1]" />
      </linearGradient>
    </defs>
    <rect width="300" height="240" :fill="`url(#${gid})`" />
    <circle
      v-for="(b, i) in bubbles"
      :key="i"
      :cx="b.cx"
      :cy="b.cy"
      :r="b.r"
      :fill="b.color"
      :opacity="b.opacity"
    />
    <!-- 云朵 -->
    <g fill="#ffffff" opacity="0.85">
      <ellipse :cx="star.cx - 70" :cy="star.cy + 60" rx="34" ry="16" />
      <ellipse :cx="star.cx - 46" :cy="star.cy + 52" rx="22" ry="14" />
    </g>
    <!-- 主星星 -->
    <path
      :transform="`translate(${star.cx} ${star.cy})`"
      :fill="palette[3] || '#fff'"
      d="M0 -34 C3.5 -12 12 -3.5 34 0 C12 3.5 3.5 12 0 34 C-3.5 12 -12 3.5 -34 0 C-12 -3.5 -3.5 -12 0 -34z"
    />
    <circle :cx="star.cx + 52" :cy="star.cy - 34" r="5" fill="#fff" opacity="0.9" />
    <circle :cx="star.cx - 46" :cy="star.cy - 20" r="3.5" fill="#fff" opacity="0.8" />
  </svg>
</template>

<style scoped>
.work-art {
  width: 100%;
  height: 100%;
  display: block;
}
</style>
