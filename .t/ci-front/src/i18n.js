import { ref } from 'vue'

export const languages = { 'zh-CN': '简体中文', 'en-US': 'English', 'ja-JP': '日本語' }
const key = 'momo-locale'
function stored() {
  try {
    const saved = localStorage.getItem(key)
    if (Object.hasOwn(languages, saved)) return saved
  } catch { /* storage unavailable */ }
  return 'zh-CN'
}
export const locale = ref(stored())
if (typeof document !== 'undefined') document.documentElement.lang = locale.value
export function setLocale(code) {
  if (!Object.hasOwn(languages, code)) return false
  locale.value = code
  document.documentElement.lang = code
  try { localStorage.setItem(key, code) } catch { /* storage unavailable */ }
  return true
}
export function tr(zh, en, ja) {
  return ({ 'zh-CN': zh, 'en-US': en, 'ja-JP': ja })[locale.value] ?? zh
}
