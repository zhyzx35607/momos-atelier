import { getProjectFiles } from '../delivery-gallery/store.js'

export const CLIENT_FEEDBACK_KEY = 'momo-client-feedback-v1'

const feedbackStatuses = new Set(['pending', 'in-progress', 'completed'])
let fallbackId = 0

function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `feedback-${Date.now()}-${++fallbackId}`
}

function readJson(storage, key, fallback) {
  try {
    const value = storage.getItem(key)
    return value ? JSON.parse(value) : fallback
  } catch {
    return fallback
  }
}

function normalizeFeedback(entry) {
  if (!entry || typeof entry.id !== 'string' || typeof entry.projectId !== 'string' || typeof entry.content !== 'string') return null
  return {
    id: entry.id,
    projectId: entry.projectId,
    content: entry.content,
    artworkId: typeof entry.artworkId === 'string' ? entry.artworkId : '',
    artworkName: typeof entry.artworkName === 'string' ? entry.artworkName : '',
    status: feedbackStatuses.has(entry.status) ? entry.status : 'pending',
    createdAt: typeof entry.createdAt === 'string' ? entry.createdAt : '',
    updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : '',
  }
}

function readAll(storage) {
  const entries = readJson(storage, CLIENT_FEEDBACK_KEY, [])
  return Array.isArray(entries) ? entries.map(normalizeFeedback).filter(Boolean) : []
}

function persist(entries, storage) {
  storage.setItem(CLIENT_FEEDBACK_KEY, JSON.stringify(entries))
}

export function listClientFeedback(projectId, storage = globalThis.localStorage) {
  const id = String(projectId || '')
  if (!id) return []
  return readAll(storage).filter(entry => entry.projectId === id)
}

export function addClientFeedback(projectId, content, artworkId = '', storage = globalThis.localStorage) {
  const id = String(projectId || '')
  const text = String(content ?? '').trim()
  const linkedArtworkId = String(artworkId || '')
  if (!id || !text) return null

  let artworkName = ''
  if (linkedArtworkId) {
    const artwork = getProjectFiles(id, storage).find(file => file.id === linkedArtworkId)
    if (!artwork) return null
    artworkName = artwork.name
  }

  const now = new Date().toISOString()
  const feedback = {
    id: makeId(),
    projectId: id,
    content: text,
    artworkId: linkedArtworkId,
    artworkName,
    status: 'pending',
    createdAt: now,
    updatedAt: now,
  }
  persist([feedback, ...readAll(storage)], storage)
  return feedback
}

export function updateClientFeedbackStatus(projectId, feedbackId, status, storage = globalThis.localStorage) {
  const id = String(projectId || '')
  if (!id || !feedbackStatuses.has(status)) return false

  const entries = readAll(storage)
  const found = entries.some(entry => entry.projectId === id && entry.id === String(feedbackId || ''))
  if (!found) return false

  const now = new Date().toISOString()
  persist(entries.map(entry => entry.projectId === id && entry.id === String(feedbackId)
    ? { ...entry, status, updatedAt: now }
    : entry), storage)
  return true
}

export function countOpenClientFeedback(projectId, storage = globalThis.localStorage) {
  return listClientFeedback(projectId, storage).filter(entry => entry.status !== 'completed').length
}
