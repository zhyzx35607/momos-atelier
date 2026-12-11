<script setup>
// 梦境之海的水波层：真实高度场涟漪模拟
// 鼠标划过荡开波纹，静置时自动落下"雨滴"，离屏时自动休眠省电
import { onMounted, onBeforeUnmount, ref } from 'vue'

const canvasRef = ref(null)
let ctx = null
let off = null // 低分辨率离屏画布
let offCtx = null
let img = null
let rafId = 0
let running = false
let visible = true
let io = null
let dropTimer = 0

const W = 168
let H = 96
let buf1 = null
let buf2 = null
const DAMPING = 0.982

function disturb(x, y, strength = 420, radius = 2) {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const px = x + dx
      const py = y + dy
      if (px > 0 && px < W - 1 && py > 0 && py < H - 1) {
        buf1[py * W + px] = strength
      }
    }
  }
}

function step() {
  for (let y = 1; y < H - 1; y++) {
    const row = y * W
    for (let x = 1; x < W - 1; x++) {
      const i = row + x
      let v = (buf1[i - 1] + buf1[i + 1] + buf1[i - W] + buf1[i + W]) / 2 - buf2[i]
      buf2[i] = v * DAMPING
    }
  }
  const t = buf1
  buf1 = buf2
  buf2 = t
}

function render() {
  const data = img.data
  for (let y = 1; y < H - 1; y++) {
    const row = y * W
    for (let x = 1; x < W - 1; x++) {
      const i = row + x
      // 用水平梯度近似折射高光
      const light = buf1[i - 1] - buf1[i + 1]
      const a = Math.min(Math.abs(light) * 1.6, 200)
      const o = i * 4
      data[o] = 255
      data[o + 1] = 255
      data[o + 2] = 255
      data[o + 3] = a
    }
  }
  offCtx.putImageData(img, 0, 0)
  ctx.clearRect(0, 0, canvasRef.value.width, canvasRef.value.height)
  ctx.imageSmoothingEnabled = true
  ctx.drawImage(off, 0, 0, canvasRef.value.width, canvasRef.value.height)
}

let last = 0
function loop(t) {
  if (running && visible) {
    rafId = requestAnimationFrame(loop)
    if (t - last < 1000 / 30) return // 30fps 足够顺滑
    last = t
    step()
    render()
  }
}

function toSim(e) {
  const rect = canvasRef.value.getBoundingClientRect()
  return {
    x: Math.round(((e.clientX - rect.left) / rect.width) * W),
    y: Math.round(((e.clientY - rect.top) / rect.height) * H),
  }
}

let lastMove = 0
function onPointerMove(e) {
  const now = performance.now()
  if (now - lastMove < 40) return
  lastMove = now
  const { x, y } = toSim(e)
  disturb(x, y, 320, 2)
}

function resize() {
  const c = canvasRef.value
  const rect = c.parentElement.getBoundingClientRect()
  c.width = Math.round(rect.width)
  c.height = Math.round(rect.height)
  H = Math.max(48, Math.round((rect.height / rect.width) * W))
  buf1 = new Int16Array(W * H)
  buf2 = new Int16Array(W * H)
  off.width = W
  off.height = H
  img = offCtx.createImageData(W, H)
}

onMounted(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const c = canvasRef.value
  ctx = c.getContext('2d')
  off = document.createElement('canvas')
  offCtx = off.getContext('2d')
  resize()

  const parent = c.parentElement
  parent.addEventListener('pointermove', onPointerMove, { passive: true })
  window.addEventListener('resize', resize)

  // 自动雨滴
  dropTimer = setInterval(() => {
    if (visible) disturb(4 + Math.floor(Math.random() * (W - 8)), 4 + Math.floor(Math.random() * (H - 8)), 500, 1)
  }, 900)

  // 离屏休眠
  io = new IntersectionObserver((entries) => {
    visible = entries[0].isIntersecting
    if (visible && !running) {
      running = true
      rafId = requestAnimationFrame(loop)
    }
  })
  io.observe(parent)

  running = true
  rafId = requestAnimationFrame(loop)

  onBeforeUnmount(() => {
    parent.removeEventListener('pointermove', onPointerMove)
  })
})

onBeforeUnmount(() => {
  cancelAnimationFrame(rafId)
  clearInterval(dropTimer)
  window.removeEventListener('resize', resize)
  io?.disconnect()
  running = false
})
</script>

<template>
  <canvas ref="canvasRef" class="sea-ripple" aria-hidden="true"></canvas>
</template>

<style scoped>
.sea-ripple {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  mix-blend-mode: screen;
  opacity: 0.8;
  z-index: 1;
}
</style>
