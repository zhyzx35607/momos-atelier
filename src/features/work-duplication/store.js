export const WORK_COPY_STORAGE_KEY = 'momo-work-duplicates-v1'

function defaultStorage() {
  try {
    return globalThis.localStorage
  } catch {
    return null
  }
}

function saveCopies(copies, storage) {
  if (!storage) throw new Error('Local storage is unavailable.')
  storage.setItem(WORK_COPY_STORAGE_KEY, JSON.stringify(copies))
}

export function loadWorkCopies(storage = defaultStorage()) {
  try {
    const copies = JSON.parse(storage?.getItem(WORK_COPY_STORAGE_KEY) || '[]')
    if (!Array.isArray(copies)) return []
    return copies.filter((work) => work && typeof work.id === 'string'
      && typeof work.sourceId === 'string' && typeof work.sceneId === 'string'
      && Array.isArray(work.palette) && Array.isArray(work.tools))
  } catch {
    return []
  }
}

export function getWorkCopy(id, storage = defaultStorage()) {
  return loadWorkCopies(storage).find((work) => work.id === id) ?? null
}

export function createWorkCopy(work, storage = defaultStorage()) {
  if (!work || typeof work.id !== 'string' || !work.id) {
    throw new TypeError('An artwork with an id is required.')
  }
  const copies = loadWorkCopies(storage)
  const source = JSON.parse(JSON.stringify(work))
  const suffix = globalThis.crypto?.randomUUID?.()
    ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  const copy = {
    ...source,
    id: `work-copy-${suffix}`,
    sourceId: work.sourceId || work.id,
    sceneId: work.sceneId || work.id,
    title: `${source.title}（副本）`,
    en: `${source.en || source.title} (Copy)`,
    jp: `${source.jp || source.title}（コピー）`,
  }
  saveCopies([...copies, copy], storage)
  return copy
}

export function updateWorkCopy(id, patch, storage = defaultStorage()) {
  const copies = loadWorkCopies(storage)
  const index = copies.findIndex((work) => work.id === id)
  if (index < 0) return null
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    throw new TypeError('An artwork update must be an object.')
  }
  const current = copies[index]
  const updated = JSON.parse(JSON.stringify({
    ...current,
    ...patch,
    id: current.id,
    sourceId: current.sourceId,
    sceneId: current.sceneId,
  }))
  copies[index] = updated
  saveCopies(copies, storage)
  return updated
}
