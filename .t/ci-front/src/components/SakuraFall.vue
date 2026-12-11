<script setup>
// 全站樱花花瓣飘落（canvas 实现，尊重 prefers-reduced-motion）
import { onMounted, onBeforeUnmount, ref } from 'vue'

const canvasRef = ref(null)
let ctx = null
let rafId = 0
let petals = []
let w = 0
let h = 0
let wind = 0

const PETAL_COUNT = () => Math.min(18, Math.floor(window.innerWidth / 80))

function makePetal(scatterY = false) {
  const size = 6 + Math.random() * 8
  return {
    x: Math.random() * w,
    y: scatterY ? Math.random() * h : -20 - Math.random() * 40,
    size,
    speedY: 0.5 + Math.random() * 1.1,
    swayAmp: 20 + Math.random() * 40,
    swaySpeed: 0.004 + Math.random() * 0.008,
    phase: Math.random() * Math.PI * 2,
    rotate: Math.random() * Math.PI * 2,
    rotateSpeed: (Math.random() - 0.5) * 0.03,
    opacity: 0.5 + Math.random() * 0.5,
    hue: Math.random() < 0.75 ? 0 : 1, // 0 粉 1 淡紫
  }
}

function drawPetal(p, t) {
  const x = p.x + Math.sin(t * p.swaySpeed + p.phase) * p.swayAmp
  ctx.save()
  ctx.translate(x, p.y)
  ctx.rotate(p.rotate)
  ctx.globalAlpha = p.opacity
  ctx.fillStyle = p.hue === 0 ? '#ffb7c9' : '#d9c9f0'
  // 樱花花瓣：两个圆弧组成的缺口水滴形
  const s = p.size
  ctx.beginPath()
  ctx.moveTo(0, -s)
  ctx.bezierCurveTo(s * 0.9, -s * 0.6, s * 0.7, s * 0.6, 0, s)
  ctx.bezierCurveTo(-s * 0.7, s * 0.6, -s * 0.9, -s * 0.6, 0, -s)
  ctx.fill()
  // 顶端小缺口（樱花花瓣标志）
  ctx.globalAlpha = p.opacity * 0.9
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.beginPath()
  ctx.moveTo(-s * 0.22, -s * 0.9)
  ctx.lineTo(0, -s * 0.55)
  ctx.lineTo(s * 0.22, -s * 0.9)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

let last = 0
function loop(t) {
  rafId = requestAnimationFrame(loop)
  if (t - last < 1000 / 30) return // 限帧 30fps，省电
  last = t
  ctx.clearRect(0, 0, w, h)
  wind = Math.sin(t * 0.0004) * 0.4
  for (const p of petals) {
    p.y += p.speedY
    p.x += wind
    p.rotate += p.rotateSpeed
    if (p.y > h + 30 || p.x < -60 || p.x > w + 60) {
      Object.assign(p, makePetal())
    }
    drawPetal(p, t)
  }
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  w = window.innerWidth
  h = window.innerHeight
  const c = canvasRef.value
  c.width = w * dpr
  c.height = h * dpr
  c.style.width = w + 'px'
  c.style.height = h + 'px'
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
}

onMounted(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  ctx = canvasRef.value.getContext('2d')
  resize()
  petals = Array.from({ length: PETAL_COUNT() }, () => makePetal(true))
  rafId = requestAnimationFrame(loop)
  window.addEventListener('resize', resize)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(rafId)
  window.removeEventListener('resize', resize)
})
</script>

<template>
  <canvas ref="canvasRef" class="sakura-canvas" aria-hidden="true"></canvas>
</template>

<style scoped>
.sakura-canvas {
  position: fixed;
  inset: 0;
  z-index: 60;
  pointer-events: none;
}
</style>
