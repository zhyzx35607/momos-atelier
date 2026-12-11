import { getPortal, readPortals, updatePortal } from '../client-portal/store.js'

function makeId(prefix) {
  return globalThis.crypto?.randomUUID?.() ?? `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function clamp(value) {
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(1, Math.max(0, number)) : 0
}

function timestamp(value) {
  return String(value || new Date().toISOString())
}

function normalizeImage(image = {}) {
  const source = image || {}
  return {
    name: String(source.name ?? ''),
    type: String(source.type ?? ''),
    dataUrl: String(source.dataUrl ?? ''),
  }
}

function normalizeVersion(version = {}, index = 0) {
  const source = version || {}
  return {
    id: String(source.id || `version-${index + 1}`),
    label: String(source.label || source.image?.name || `Version ${index + 1}`),
    image: normalizeImage(source.image),
    createdAt: String(source.createdAt || ''),
  }
}

function normalizeComment(comment = {}, index = 0) {
  const source = comment || {}
  return {
    id: String(source.id || `comment-${index + 1}`),
    author: String(source.author || 'Unknown author'),
    text: String(source.text ?? ''),
    createdAt: timestamp(source.createdAt),
  }
}

function normalizeRequest(request = {}, index = 0) {
  const source = request || {}
  const createdAt = timestamp(source.createdAt)
  return {
    id: String(source.id || `request-${index + 1}`),
    versionId: String(source.versionId ?? ''),
    x: clamp(source.x),
    y: clamp(source.y),
    status: source.status === 'resolved' ? 'resolved' : 'open',
    comments: Array.isArray(source.comments) ? source.comments.map(normalizeComment) : [],
    createdAt,
    updatedAt: timestamp(source.updatedAt || createdAt),
  }
}

function normalizeReview(review = {}, briefId = '') {
  const source = review || {}
  return {
    briefId: String(briefId || source.briefId || ''),
    versions: Array.isArray(source.versions) ? source.versions.map(normalizeVersion) : [],
    requests: Array.isArray(source.requests) ? source.requests.map(normalizeRequest) : [],
  }
}

function emptyReview(briefId) {
  return { briefId, versions: [], requests: [] }
}

export function getRevisionReview(briefId, storage = globalThis.localStorage) {
  const id = String(briefId || '')
  if (!id) return emptyReview('')
  const portal = storage === globalThis.localStorage
    ? getPortal(id)
    : readPortals(storage).find((item) => item.briefId === id)
  return normalizeReview(portal?.revisionReview, id)
}

export function listRevisionRequests(briefId, { versionId = '', status = 'all' } = {}) {
  return getRevisionReview(briefId).requests.filter((request) => (
    (!versionId || request.versionId === String(versionId))
    && (status === 'all' || request.status === status)
  ))
}

export function saveRevisionReview(briefId, review) {
  const id = String(briefId || '')
  if (!id) return false
  const normalized = normalizeReview(review, id)
  return updatePortal(id, { revisionReview: normalized }) ? normalized : false
}

export function addArtworkVersion(briefId, version) {
  const review = getRevisionReview(briefId)
  const normalizedVersion = normalizeVersion({ ...version, id: version?.id || makeId('version') }, review.versions.length)
  if (review.versions.some((item) => item.id === normalizedVersion.id)) return review
  review.versions.push(normalizedVersion)
  return saveRevisionReview(briefId, review) || review
}

export function addRevisionRequest(briefId, versionId, x, y, text, author) {
  const review = getRevisionReview(briefId)
  if (!review.versions.some((version) => version.id === String(versionId))) return review
  const note = String(text ?? '').trim()
  if (!note) return review
  const createdAt = new Date().toISOString()
  review.requests.push({
    id: makeId('request'),
    versionId: String(versionId),
    x: clamp(x),
    y: clamp(y),
    status: 'open',
    comments: [{ id: makeId('comment'), author: String(author || 'Unknown author'), text: note, createdAt }],
    createdAt,
    updatedAt: createdAt,
  })
  return saveRevisionReview(briefId, review) || review
}

export function addRevisionComment(briefId, requestId, text, author) {
  const review = getRevisionReview(briefId)
  const request = review.requests.find((item) => item.id === requestId)
  const commentText = String(text ?? '').trim()
  if (!request || !commentText) return review
  const createdAt = new Date().toISOString()
  request.comments.push({
    id: makeId('comment'),
    author: String(author || 'Unknown author'),
    text: commentText,
    createdAt,
  })
  request.updatedAt = createdAt
  return saveRevisionReview(briefId, review) || review
}

export function setRevisionStatus(briefId, requestId, status) {
  if (status !== 'open' && status !== 'resolved') return getRevisionReview(briefId)
  const review = getRevisionReview(briefId)
  const request = review.requests.find((item) => item.id === requestId)
  if (!request) return review
  request.status = status
  request.updatedAt = new Date().toISOString()
  return saveRevisionReview(briefId, review) || review
}

export function openRevisionCount(review, versionId = '') {
  return normalizeReview(review).requests.filter((request) => (
    request.status === 'open' && (!versionId || request.versionId === String(versionId))
  )).length
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character])
}

function printableImageUrl(value) {
  return /^data:image\/[\w.+-]+;base64,[a-z\d+/]+=*$/i.test(value) ? value : ''
}

export function exportRevisionChecklist(review, projectLabel = 'Artwork revision checklist') {
  const normalized = normalizeReview(review)
  const title = String(projectLabel || 'Artwork revision checklist')
  const versionSections = normalized.versions.map((version) => {
    const requests = normalized.requests.filter((request) => request.versionId === version.id)
    const imageUrl = printableImageUrl(version.image.dataUrl)
    const pins = imageUrl
      ? requests.map((request, index) => `<span class="pin" style="left:${request.x * 100}%;top:${request.y * 100}%">${index + 1}</span>`).join('')
      : ''
    const image = imageUrl
      ? `<div class="artwork"><img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(version.image.name || version.label)}">${pins}</div>`
      : ''
    const rows = requests.length
      ? requests.map((request, index) => {
        const comments = request.comments.map((comment) => `<p class="comment"><strong>${escapeHtml(comment.author)}</strong> · ${escapeHtml(comment.text)}</p>`).join('')
        const status = request.status === 'resolved' ? 'Resolved' : 'Open'
        return `<li><label><input type="checkbox"><span><strong>Request ${index + 1}</strong> <small>${status} · ${Math.round(request.x * 100)}%, ${Math.round(request.y * 100)}%</small>${comments}</span></label></li>`
      }).join('')
      : '<li class="empty">No revision requests for this version.</li>'
    return `<section class="version"><h2>${escapeHtml(version.label)}</h2>${image}<ol>${rows}</ol></section>`
  }).join('')
  const content = versionSections || '<p class="empty">No artwork versions or revision requests.</p>'
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title>
<style>
*{box-sizing:border-box}body{font:16px/1.5 system-ui,sans-serif;color:#272238;max-width:960px;margin:32px auto;padding:0 24px}h1{margin:0 0 24px;font-size:28px}.version{margin:0 0 32px;break-inside:avoid}.version h2{font-size:20px}.artwork{position:relative;max-width:100%;margin:12px 0 18px;background:#f4f1fa}.artwork img{display:block;width:100%;height:auto}.pin{position:absolute;display:grid;place-items:center;width:28px;height:28px;transform:translate(-50%,-50%);border:2px solid #fff;border-radius:50%;background:#e85d91;color:#fff;font-weight:700}.version ol{display:grid;gap:8px;list-style:none;padding:0}.version li{padding:12px;border:1px solid #ded9e6;border-radius:10px;break-inside:avoid}.version li label{display:flex;align-items:flex-start;gap:10px}.version input{margin-top:6px}.version small{margin-left:8px;color:#625b70}.comment{margin:.4rem 0 0;white-space:pre-wrap}.empty{color:#625b70}@media print{body{max-width:none;margin:0;padding:0}.version{break-inside:auto}.artwork,.version li{print-color-adjust:exact;-webkit-print-color-adjust:exact}h1{font-size:22px}}
</style></head><body><h1>${escapeHtml(title)}</h1>${content}</body></html>`
}
