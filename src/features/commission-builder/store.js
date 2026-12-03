import { reactive } from 'vue'

export const commissionStorageKey = 'momo-commission-briefs-v1'

export function readBriefs(storage = globalThis.localStorage) {
  try {
    const data = JSON.parse(storage.getItem(commissionStorageKey))
    return Array.isArray(data)
      ? data.filter(brief => brief && typeof brief.id === 'string' && typeof brief.clientName === 'string' && typeof brief.email === 'string' && typeof brief.idea === 'string')
      : []
  } catch {
    return []
  }
}

let initialBriefs = []
try { initialBriefs = readBriefs() } catch { /* storage unavailable */ }
export const briefs = reactive(initialBriefs)

function persist(next) {
  localStorage.setItem(commissionStorageKey, JSON.stringify(next))
  briefs.splice(0, briefs.length, ...next)
}

export function saveBrief(brief) {
  const entry = {
    ...brief,
    id: `commission-${crypto.randomUUID?.() ?? Date.now().toString(36)}`,
    status: 'new',
    createdAt: new Date().toISOString(),
  }
  persist([entry, ...briefs])
  return entry
}

export function updateBriefStatus(id, status) {
  if (!['new', 'discussing', 'accepted'].includes(status)) return false
  const next = briefs.map(brief => brief.id === id ? { ...brief, status } : brief)
  persist(next)
  return true
}
