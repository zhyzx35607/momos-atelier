import { getEditableWork } from '../work-duplication/api.js'

export function resolveWorkReference(workId) {
  if (typeof workId !== 'string' || !workId) return null
  try {
    const work = getEditableWork(workId)
    if (!work || typeof work.title !== 'string' || !work.title.trim()) return null
    const base = new URL(import.meta.env.BASE_URL, window.location.origin)
    return {
      id: work.id,
      title: work.title,
      url: `${base.href}#/works?work=${encodeURIComponent(work.id)}`,
    }
  } catch {
    return null
  }
}
