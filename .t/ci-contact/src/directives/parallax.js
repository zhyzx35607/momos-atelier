// v-parallax：滚动视差指令
// 用法：v-parallax="0.3"（正数 = 滚动时相对下移，负数 = 相对上移，绝对值越大越明显）
const items = new Set()
let ticking = false
let listening = false

function update() {
  ticking = false
  const vh = window.innerHeight
  for (const el of items) {
    const speed = parseFloat(el.dataset.parallaxSpeed || '0')
    const r = el.getBoundingClientRect()
    const offset = r.top + r.height / 2 - vh / 2
    // 用独立的 translate 属性，避免覆写元素自身的 transform
    el.style.translate = `0 ${(-offset * speed).toFixed(1)}px`
  }
}

function onScroll() {
  if (!ticking) {
    ticking = true
    requestAnimationFrame(update)
  }
}

function ensureListener() {
  if (listening) return
  listening = true
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onScroll)
}

function cleanupListener() {
  if (!listening || items.size > 0) return
  listening = false
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('resize', onScroll)
}

export default {
  mounted(el, binding) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    el.dataset.parallaxSpeed = String(binding.value ?? 0.2)
    el.style.willChange = 'translate'
    items.add(el)
    ensureListener()
    update()
  },
  updated(el, binding) {
    el.dataset.parallaxSpeed = String(binding.value ?? 0.2)
  },
  unmounted(el) {
    items.delete(el)
    el.style.translate = ''
    cleanupListener()
  },
}
