import { works } from '../../data/works.js'

export const WORK_COPY_STORAGE_KEY = 'momo-work-duplicates-v1'
export const WORK_ORIGINAL_STORAGE_KEY = 'momo-work-originals-v1'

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

function loadOriginalOverrides(storage) {
  try {
    const originals = JSON.parse(storage?.getItem(WORK_ORIGINAL_STORAGE_KEY) || '[]')
    if (!Array.isArray(originals)) return []
    return originals.filter((work) => work && typeof work.id === 'string'
      && typeof work.title === 'string' && typeof work.desc === 'string'
      && Array.isArray(work.palette) && work.palette.every((color) => typeof color === 'string')
      && Array.isArray(work.tools))
  } catch {
    return []
  }
}

function applyWorkPatch(current, patch) {
  return JSON.parse(JSON.stringify({
    ...current,
    ...patch,
    id: current.id,
    sourceId: current.sourceId,
    sceneId: current.sceneId,
  }))
}

export function loadOriginalWorks(storage = defaultStorage()) {
  const overrides = new Map(loadOriginalOverrides(storage).map((work) => [work.id, work]))
  return works.map((work) => applyWorkPatch(work, overrides.get(work.id)))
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

export function getEditableWork(id, storage = defaultStorage()) {
  return getWorkCopy(id, storage)
    ?? loadOriginalWorks(storage).find((work) => work.id === id)
    ?? null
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
  const updated = applyWorkPatch(current, patch)
  copies[index] = updated
  saveCopies(copies, storage)
  return updated
}

export function updateEditableWork(id, patch, storage = defaultStorage()) {
  const copy = updateWorkCopy(id, patch, storage)
  if (copy) return copy

  const current = loadOriginalWorks(storage).find((work) => work.id === id)
  if (!current) return null
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    throw new TypeError('作品更新内容必须为对象。')
  }
  const updated = applyWorkPatch(current, patch)
  const originals = loadOriginalOverrides(storage).filter((work) => work.id !== id)
  if (!storage) throw new Error('本机存储不可用。')
  storage.setItem(WORK_ORIGINAL_STORAGE_KEY, JSON.stringify([...originals, updated]))
  return updated
}
