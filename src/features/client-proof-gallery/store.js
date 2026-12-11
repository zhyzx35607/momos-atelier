import { getProjectFiles } from '../delivery-gallery/store.js'

export const PROOF_GALLERIES_KEY = 'momo-client-proof-galleries-v1'
export const PROOF_GALLERY_FEEDBACK_KEY = 'momo-client-proof-gallery-feedback-v1'

const statuses = new Set(['liked', 'changes-requested', 'selected', 'none'])

function readJson(storage, key, fallback) {
  try {
    const value = storage.getItem(key)
    return value ? JSON.parse(value) : fallback
  } catch {
    return fallback
  }
}

function makeToken() {
  return globalThis.crypto?.randomUUID?.() ?? `proof-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function normalizeGallery(gallery = {}) {
  const token = String(gallery.token || '')
  const projectId = String(gallery.projectId || '')
  if (!token || !projectId) return null
  return {
    token,
    projectId,
    title: String(gallery.title || ''),
    files: Array.isArray(gallery.files) ? gallery.files.map(file => ({
      id: String(file.id || ''),
      name: String(file.name || '作品'),
      type: String(file.type || 'image/jpeg'),
      size: Number(file.size) || 0,
      dataUrl: String(file.dataUrl || ''),
      versionLabel: String(file.versionLabel || ''),
      createdAt: String(file.createdAt || ''),
    })).filter(file => file.id) : [],
    editorKey: String(gallery.editorKey || ''),
    updatedAt: String(gallery.updatedAt || ''),
  }
}

function galleryForStorage(gallery) {
  return { ...gallery, files: gallery.files.map(({ dataUrl, ...file }) => file) }
}

function readGalleries(storage) {
  const stored = readJson(storage, PROOF_GALLERIES_KEY, [])
  return Array.isArray(stored) ? stored.map(normalizeGallery).filter(Boolean) : []
}

function withProjectFiles(gallery, storage) {
  if (!gallery) return null
  const projectFiles = new Map(getProjectFiles(gallery.projectId, storage).map(file => [file.id, file]))
  return {
    ...gallery,
    files: gallery.files.map(file => {
      const projectFile = projectFiles.get(file.id)
      return {
        ...projectFile,
        ...file,
        dataUrl: file.dataUrl || projectFile?.dataUrl || '',
        versionLabel: file.versionLabel || projectFile?.versionLabel || '',
        createdAt: file.createdAt || projectFile?.createdAt || '',
      }
    }),
  }
}

export function createProofGallery(gallery, storage = globalThis.localStorage) {
  const normalized = normalizeGallery({ ...gallery, token: gallery.token || makeToken() })
  if (!normalized || normalized.files.length === 0) throw new Error('请先选择至少一张委托作品。')
  const galleries = readGalleries(storage)
  const next = [galleryForStorage(normalized), ...galleries.filter(item => item.projectId !== normalized.projectId)]
  storage.setItem(PROOF_GALLERIES_KEY, JSON.stringify(next))
  return normalized
}

export function getProofGalleryByProject(projectId, storage = globalThis.localStorage) {
  const gallery = readGalleries(storage).find(item => item.projectId === String(projectId || '')) || null
  return withProjectFiles(gallery, storage)
}

export function getProofGalleryByToken(token, storage = globalThis.localStorage) {
  const gallery = readGalleries(storage).find(item => item.token === String(token || '')) || null
  return withProjectFiles(gallery, storage)
}

export function saveProofGalleryFeedback(token, artworkId, status, storage = globalThis.localStorage) {
  const id = String(artworkId || '')
  if (!statuses.has(status)) return null
  const gallery = getProofGalleryByToken(token, storage)
  if (!gallery || !gallery.files.some(file => file.id === id)) return null

  const records = readJson(storage, PROOF_GALLERY_FEEDBACK_KEY, {})
  const existing = Array.isArray(records?.[token]) ? records[token] : []
  const feedback = status === 'none'
    ? existing.filter(item => item.artworkId !== id)
    : [...existing.filter(item => item.artworkId !== id), { artworkId: id, status, submittedAt: new Date().toISOString() }]
  storage.setItem(PROOF_GALLERY_FEEDBACK_KEY, JSON.stringify({ ...records, [token]: feedback }))
  return feedback.find(item => item.artworkId === id) || null
}

export function getProofGalleryFeedback(token, storage = globalThis.localStorage) {
  const records = readJson(storage, PROOF_GALLERY_FEEDBACK_KEY, {})
  const feedback = records?.[String(token || '')]
  if (Array.isArray(feedback)) return feedback.filter(item => item && statuses.has(item.status))
  // Migrate feedback saved by the first local-only version of this feature.
  if (feedback && typeof feedback === 'object') {
    return Object.entries(feedback).filter(([, item]) => item && statuses.has(item.status) && item.status !== 'none')
      .map(([artworkId, item]) => ({ artworkId, status: item.status, submittedAt: item.submittedAt || '' }))
  }
  return []
}
