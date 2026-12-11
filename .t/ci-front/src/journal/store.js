import { reactive } from 'vue'

export const storageKey = 'momo-journal-v2'
export function readEntries(storage) {
  try {
    const data = JSON.parse(storage.getItem(storageKey))
    return Array.isArray(data) ? data.filter(e => e && typeof e.id === 'string' && /^local-[a-z0-9-]+$/.test(e.id) && ['title', 'markdown', 'date'].every(k => typeof e[k] === 'string')) : []
  } catch {
    return []
  }
}
let initial = []
try { initial = readEntries(localStorage) } catch { /* storage unavailable */ }
export const entries = reactive(initial)
export function saveEntry({ id, title, markdown }) {
  const existing = entries.findIndex(e => e.id === id)
  const entry = { id: existing < 0 ? 'local-' + (crypto.randomUUID?.() ?? Date.now().toString(36)) : id, title: title.trim(), markdown, date: new Date().toISOString().slice(0, 10) }
  const next = [...entries]
  if (existing < 0) next.unshift(entry)
  else next.splice(existing, 1, entry)
  localStorage.setItem(storageKey, JSON.stringify(next))
  entries.splice(0, entries.length, ...next)
  return entry
}
export function journalPost(entry) {
  return {
    ...entry,
    cover: ['#a77ba0', '#6c659f'],
    excerpt: entry.markdown.replace(/[#*`>]/g, '').trim().slice(0, 110),
    tags: [],
  }
}

export function downloadMarkdown(title, markdown) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(new Blob(['# ' + title.replace(/[\r\n]/g, ' ') + '\n\n' + markdown], { type: 'text/markdown;charset=utf-8' }))
  link.href = url
  link.download = (title.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 80) || 'journal') + '.md'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
