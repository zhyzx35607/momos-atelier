export const WORK_DRAFT_STORAGE_PREFIX = 'momo-work-draft-v1:'

function draftKey(id) {
  if (typeof id !== 'string' || !id.trim()) {
    throw new TypeError('请提供有效的作品编号。')
  }
  return `${WORK_DRAFT_STORAGE_PREFIX}${id}`
}

function draftStorage(storage) {
  const target = storage === undefined ? globalThis.localStorage : storage
  if (!target) throw new Error('本机存储不可用。')
  return target
}

function hasDraftFields(draft) {
  return draft && typeof draft === 'object' && !Array.isArray(draft)
    && typeof draft.title === 'string' && typeof draft.description === 'string'
    && Array.isArray(draft.palette) && draft.palette.every((color) => typeof color === 'string')
}

export function loadWorkDraft(id, storage) {
  const value = draftStorage(storage).getItem(draftKey(id))
  if (value === null) return null
  try {
    const draft = JSON.parse(value)
    if (!hasDraftFields(draft) || draft.workId !== id || typeof draft.updatedAt !== 'string'
      || !Number.isFinite(Date.parse(draft.updatedAt))
      || new Date(draft.updatedAt).toISOString() !== draft.updatedAt) return null
    return {
      workId: draft.workId,
      title: draft.title,
      description: draft.description,
      palette: [...draft.palette],
      updatedAt: draft.updatedAt,
    }
  } catch {
    return null
  }
}

export function saveWorkDraft(id, input, storage) {
  const key = draftKey(id)
  if (!hasDraftFields(input)) throw new TypeError('作品草稿格式无效。')
  const draft = {
    workId: id,
    title: input.title,
    description: input.description,
    palette: [...input.palette],
    updatedAt: new Date().toISOString(),
  }
  draftStorage(storage).setItem(key, JSON.stringify(draft))
  return draft
}

export function removeWorkDraft(id, storage) {
  draftStorage(storage).removeItem(draftKey(id))
  return true
}
