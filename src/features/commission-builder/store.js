import { reactive } from 'vue'

export const commissionStorageKey = 'momo-commission-briefs-v1'
const statuses = ['new', 'discussing', 'accepted', 'completed']
let fallbackId = 0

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
    id: `commission-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${++fallbackId}`}`,
    status: 'new',
    createdAt: new Date().toISOString(),
  }
  persist([entry, ...briefs])
  return entry
}

export function updateBriefStatus(id, status) {
  if (!statuses.includes(status) || !briefs.some(brief => brief.id === id)) return false
  const next = briefs.map(brief => brief.id === id ? { ...brief, status } : brief)
  persist(next)
  return true
}

export function updateBriefDeliveryDate(id, deliveryDate) {
  if (typeof deliveryDate !== 'string') return false
  if (deliveryDate !== '') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate)) return false
    const date = new Date(`${deliveryDate}T00:00:00.000Z`)
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== deliveryDate) return false
  }
  if (!briefs.some(brief => brief.id === id)) return false

  const next = briefs.map(brief => brief.id === id ? { ...brief, deliveryDate } : brief)
  persist(next)
  return true
}
