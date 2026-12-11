import { ref } from 'vue'

export function initialTheme(storage, dark = false) {
  try {
    const saved = storage?.getItem('momo-theme')
    if (saved === 'day' || saved === 'night') return saved
  } catch { /* storage unavailable */ }
  return dark ? 'night' : 'day'
}

export const theme = ref('day')
let animation
export function applyTheme(value) {
  if (value !== 'day' && value !== 'night') return false
  theme.value = value
  document.documentElement.dataset.theme = value
  try { localStorage.setItem('momo-theme', value) } catch { /* storage unavailable */ }
  return true
}
export function restoreTheme() {
  let storage
  try { storage = window.localStorage } catch { /* storage unavailable */ }
  applyTheme(initialTheme(storage, window.matchMedia?.('(prefers-color-scheme: dark)').matches))
}
export function toggleTheme(event) {
  animation?.finish()
  const next = theme.value === 'day' ? 'night' : 'day'
  const target = event?.currentTarget
  if (!target || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || !target.animate) {
    applyTheme(next)
    return
  }
  const rect = target.getBoundingClientRect()
  const center = (rect.left + rect.width / 2) + 'px ' + (rect.top + rect.height / 2) + 'px'
  const splash = document.createElement('div')
  splash.style.cssText = 'position:fixed;inset:0;z-index:9999;pointer-events:none;background:' + (next === 'night' ? '#2b2440' : '#fff5f7')
  splash.setAttribute('aria-hidden', 'true')
  document.body.append(splash)
  animation = splash.animate([{ clipPath: 'circle(0px at ' + center + ')' }, { clipPath: 'circle(160% at ' + center + ')' }], { duration: 550, easing: 'ease-in-out', fill: 'both' })
  animation.onfinish = () => { applyTheme(next); splash.remove(); animation = null }
}
