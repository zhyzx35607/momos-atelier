// v-reveal：滚动进入视口时弹入，离开后重新武装（滚回再滚来会重播）
// 用法：v-reveal 或 v-reveal="120"（延迟毫秒）
const observer =
  typeof window !== 'undefined' && 'IntersectionObserver' in window
    ? new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            entry.target.classList.toggle('is-in', entry.isIntersecting)
          }
        },
        { threshold: 0.12 }
      )
    : null

export default {
  mounted(el, binding) {
    el.classList.add('reveal')
    if (typeof binding.value === 'number') {
      el.style.setProperty('--reveal-delay', `${binding.value}ms`)
    }
    if (observer) {
      observer.observe(el)
    } else {
      el.classList.add('is-in')
    }
  },
  unmounted(el) {
    observer?.unobserve(el)
  },
}
