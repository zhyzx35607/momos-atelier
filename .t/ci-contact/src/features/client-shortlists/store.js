export const CLIENT_SHORTLISTS_KEY = 'momo-client-shortlists-v1'

function now() {
  return new Date().toISOString()
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `shortlist-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function readJson(storage, fallback = []) {
  try {
    const value = storage?.getItem(CLIENT_SHORTLISTS_KEY)
    return value ? JSON.parse(value) : fallback
  } catch {
    return fallback
  }
}

function normalizeItem(item = {}, index = 0) {
  const artworkId = String(item.artworkId || item.assetId || item.id || '')
  if (!artworkId) return null
  return {
    artworkId,
    // 客户画廊的每个交付文件本身就是一个不可变作品版本。
    versionId: String(item.versionId || item.version?.id || artworkId),
    name: String(item.name || item.title || `作品 ${index + 1}`),
    versionLabel: String(item.versionLabel || item.version?.label || item.versionId || item.version?.id || artworkId),
  }
}

function normalizeItems(items) {
  const normalized = (Array.isArray(items) ? items : []).map(normalizeItem).filter(Boolean)
  return [...new Map(normalized.map((item) => [item.artworkId, item])).values()]
}

function normalizeSubmission(submission = {}, index = 0) {
  return {
    id: String(submission.id || `submission-${index + 1}`),
    submittedAt: String(submission.submittedAt || ''),
    clientName: String(submission.clientName || ''),
    note: String(submission.note ?? ''),
    items: normalizeItems(submission.items),
  }
}

function normalizeRecord(record = {}) {
  const projectId = String(record.projectId || '')
  const galleryId = String(record.galleryId || '')
  if (!projectId || !galleryId) return null
  const draft = record.draft && typeof record.draft === 'object'
    ? {
      items: normalizeItems(record.draft.items),
      note: String(record.draft.note ?? ''),
      updatedAt: String(record.draft.updatedAt || ''),
    }
    : { items: [], note: '', updatedAt: '' }
  return {
    projectId,
    galleryId,
    clientName: String(record.clientName || ''),
    draft,
    submissions: Array.isArray(record.submissions) ? record.submissions.map(normalizeSubmission) : [],
    updatedAt: String(record.updatedAt || ''),
  }
}

export function readShortlists(storage = globalThis.localStorage) {
  const parsed = readJson(storage)
  return Array.isArray(parsed) ? parsed.map(normalizeRecord).filter(Boolean) : []
}

function persist(records, storage) {
  try {
    storage?.setItem(CLIENT_SHORTLISTS_KEY, JSON.stringify(records))
    return true
  } catch {
    return false
  }
}

function recordFor(records, projectId, galleryId) {
  return records.find((record) => record.projectId === projectId && record.galleryId === galleryId) || null
}

/** 仅凭已打开的画廊入口标识读取对应草稿和提交记录。 */
export function getClientShortlist(projectId, galleryId, storage = globalThis.localStorage) {
  const project = String(projectId || '')
  const gallery = String(galleryId || '')
  if (!project || !gallery) return null
  return recordFor(readShortlists(storage), project, gallery)
}

/** 保存客户当前选择，不修改已经提交的历史快照。 */
export function saveShortlistDraft(input = {}, storage = globalThis.localStorage) {
  const projectId = String(input.projectId || '')
  const galleryId = String(input.galleryId || '')
  if (!projectId || !galleryId) return false
  const records = readShortlists(storage)
  const existing = recordFor(records, projectId, galleryId)
  const timestamp = now()
  const record = {
    ...(existing || { projectId, galleryId, submissions: [] }),
    projectId,
    galleryId,
    clientName: String(input.clientName || existing?.clientName || ''),
    draft: {
      items: normalizeItems(input.items),
      note: String(input.note ?? ''),
      updatedAt: timestamp,
    },
    submissions: existing?.submissions || [],
    updatedAt: timestamp,
  }
  const next = existing
    ? records.map((item) => item === existing ? record : item)
    : [record, ...records]
  return persist(next, storage) ? record : false
}

/** 将当前名单追加为不可变提交快照，保留此前的所有提交。 */
export function submitShortlist(input = {}, storage = globalThis.localStorage) {
  const projectId = String(input.projectId || '')
  const galleryId = String(input.galleryId || '')
  const items = normalizeItems(input.items)
  if (!projectId || !galleryId || !items.length) return false
  const records = readShortlists(storage)
  const existing = recordFor(records, projectId, galleryId)
  const timestamp = now()
  const submission = {
    id: makeId(),
    submittedAt: timestamp,
    clientName: String(input.clientName || existing?.clientName || ''),
    note: String(input.note ?? ''),
    items,
  }
  const record = {
    ...(existing || { projectId, galleryId, draft: { items: [], note: '', updatedAt: '' }, submissions: [] }),
    projectId,
    galleryId,
    clientName: submission.clientName,
    submissions: [...(existing?.submissions || []), submission],
    updatedAt: timestamp,
  }
  const next = existing
    ? records.map((item) => item === existing ? record : item)
    : [record, ...records]
  return persist(next, storage) ? submission : false
}

/** 创作者在项目详情中查看本项目所有分享入口的草稿与提交历史。 */
export function getProjectShortlists(projectId, storage = globalThis.localStorage) {
  const project = String(projectId || '')
  if (!project) return []
  return readShortlists(storage)
    .filter((record) => record.projectId === project)
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
}
