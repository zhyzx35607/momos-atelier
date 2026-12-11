<script setup>
// 鼠标星星闪光轨迹（canvas 实现）：移动时洒落小星星，淡出消失
// 触屏设备与 prefers-reduced-motion 下自动禁用；无星星时停止渲染循环
import { onMounted, onBeforeUnmount, ref } from 'vue'

const canvasRef = ref(null)
let ctx = null
let rafId = 0
let sparks = []
let w = 0
let h = 0
let lastSpawn = 0
let enabled = false

const COLORS = ['#ff8fab', '#c8b6e2', '#fdbcb4', '#a8d8ea', '#ffd166']
const LIFE = 800 // ms，与原版 CSS 动画时长一致

// 四角星路径（与原 SVG path 相同形状，归一化到半径 1）
function drawStar(x, y, scale, rot, color, alpha) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  ctx.scale(scale, scale)
  ctx.globalAlpha = alpha
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(0, -1)
  ctx.bezierCurveTo(0.08, -0.46, 0.38, -0.17, 1, 0)
  ctx.bezierCurveTo(0.38, 0.17, 0.08, 0.46, 0, 1)
  ctx.bezierCurveTo(-0.08, 0.46, -0.38, 0.17, -1, 0)
  ctx.bezierCurveTo(-0.38, -0.17, -0.08, -0.46, 0, -1)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function loop(now) {
  ctx.clearRect(0, 0, w, h)
  sparks = sparks.filter((s) => now - s.born < LIFE)
  for (const s of sparks) {
    const p = (now - s.born) / LIFE
    drawStar(
      s.x + s.dx * p,
      s.y + s.dy * p,
      s.size * (1 - 0.8 * p),
      s.rot * p,
      s.color,
      1 - p
    )
  }
  // 没有存活星星时停止循环，等有新星星再启动，省电
  rafId = sparks.length ? requestAnimationFrame(loop) : 0
}

function onMove(e) {
  const now = performance.now()
  if (now - lastSpawn < 36) return // 限制生成频率
  lastSpawn = now
  sparks.push({
    x: e.clientX,
    y: e.clientY,
    size: 4 + Math.random() * 5,
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
    dx: (Math.random() - 0.5) * 30,
    dy: 14 + Math.random() * 24,
    rot: ((Math.random() * 90 - 45) * Math.PI) / 180,
    born: now,
  })
  if (sparks.length > 24) sparks.splice(0, sparks.length - 24)
  if (!rafId) rafId = requestAnimationFrame(loop)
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
  const fine = window.matchMedia('(pointer: fine)').matches
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  enabled = fine && !reduced
  if (!enabled) return
  ctx = canvasRef.value.getContext('2d')
  resize()
  window.addEventListener('pointermove', onMove, { passive: true })
  window.addEventListener('resize', resize)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(rafId)
  if (enabled) {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('resize', resize)
  }
})
</script>

<template>
  <canvas ref="canvasRef" class="spark-canvas" aria-hidden="true"></canvas>
</template>

<style scoped>
.spark-canvas {
  position: fixed;
  inset: 0;
  z-index: 70;
  pointer-events: none;
}
</style>
