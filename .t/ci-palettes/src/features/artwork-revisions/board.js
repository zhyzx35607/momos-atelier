export const BOARD_KEY = 'momo-artwork-review'
export const BUNDLE_FORMAT = 'momos-artwork-review'

function defaultStorage() {
  return globalThis.localStorage
}

function clamp(value) {
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(1, Math.max(0, number)) : 0
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `request-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function makeAssetId() {
  return globalThis.crypto?.randomUUID?.() ?? `asset-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function normalizeImage(image = {}) {
  return {
    name: String(image.name ?? ''),
    type: String(image.type ?? ''),
    dataUrl: String(image.dataUrl ?? ''),
  }
}

function normalizeRequest(request = {}, index = 0) {
  const now = new Date().toISOString()
  return {
    id: String(request.id || `request-${index + 1}`),
    x: clamp(request.x),
    y: clamp(request.y),
    note: String(request.note ?? ''),
    status: request.status === 'addressed' ? 'addressed' : 'open',
    createdAt: String(request.createdAt || now),
    updatedAt: String(request.updatedAt || request.createdAt || now),
  }
}

function normalizeAsset(asset = {}, index = 0) {
  const sizeBytes = Number(asset.sizeBytes)
  const width = Number(asset.width)
  const height = Number(asset.height)
  return {
    id: String(asset.id || `asset-${index + 1}`),
    name: String(asset.name ?? ''),
    type: String(asset.type ?? ''),
    dataUrl: String(asset.dataUrl ?? ''),
    width: Number.isFinite(width) && width > 0 ? Math.round(width) : 0,
    height: Number.isFinite(height) && height > 0 ? Math.round(height) : 0,
    sizeBytes: Number.isFinite(sizeBytes) && sizeBytes >= 0 ? Math.round(sizeBytes) : 0,
    selectedForDelivery: asset.selectedForDelivery !== false,
    createdAt: String(asset.createdAt || new Date().toISOString()),
  }
}

function normalizeBoard(board = {}) {
  return {
    briefId: String(board.briefId || ''),
    image: normalizeImage(board.image),
    requests: Array.isArray(board.requests) ? board.requests.map(normalizeRequest) : [],
    assets: Array.isArray(board.assets) ? board.assets.map(normalizeAsset) : [],
  }
}

export function createBoard() {
  return { briefId: '', image: normalizeImage(), requests: [], assets: [] }
}

export function loadBoard(storage = defaultStorage()) {
  try {
    const saved = storage.getItem(BOARD_KEY)
    return saved ? normalizeBoard(JSON.parse(saved)) : createBoard()
  } catch {
    return createBoard()
  }
}

export function saveBoard(board, storage = defaultStorage()) {
  const normalized = normalizeBoard(board)
  storage.setItem(BOARD_KEY, JSON.stringify(normalized))
  return normalized
}

export function addRequest(board, x, y) {
  const next = normalizeBoard(board)
  next.requests.push(normalizeRequest({ id: makeId(), x, y, note: '', status: 'open' }, next.requests.length))
  return next
}

export function updateRequest(board, id, patch) {
  const next = normalizeBoard(board)
  next.requests = next.requests.map((request) => request.id === id
    ? normalizeRequest({ ...request, ...patch, updatedAt: new Date().toISOString() })
    : request)
  return next
}

export function addProjectAsset(board, asset) {
  const next = normalizeBoard(board)
  next.assets.push(normalizeAsset({ ...asset, id: makeAssetId(), selectedForDelivery: true }, next.assets.length))
  return next
}

export function setAssetDeliverySelection(board, id, selected) {
  const next = normalizeBoard(board)
  next.assets = next.assets.map((asset) => asset.id === id
    ? { ...asset, selectedForDelivery: Boolean(selected) }
    : asset)
  return next
}

export function exportBundle(board) {
  return JSON.stringify({ format: BUNDLE_FORMAT, version: 1, ...normalizeBoard(board) }, null, 2)
}

export function importBundle(bundle) {
  const parsed = typeof bundle === 'string' ? JSON.parse(bundle) : bundle
  if (!parsed || parsed.format !== BUNDLE_FORMAT || parsed.version !== 1) {
    throw new Error('This is not a supported artwork review bundle.')
  }
  const normalized = normalizeBoard(parsed)
  if (normalized.image.dataUrl && !/^data:image\/[\w.+-]+;base64,[a-z\d+/]+=*$/i.test(normalized.image.dataUrl)) {
    throw new Error('The review bundle image must be an embedded image data URL.')
  }
  return normalized
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character])
}

export function exportReviewSheet(board) {
  const review = normalizeBoard(board)
  const image = review.image.dataUrl
    ? `<img src="${escapeHtml(review.image.dataUrl)}" alt="${escapeHtml(review.image.name || 'Artwork')}" />${review.requests.map((request, index) => `<span class="pin" style="left:${request.x * 100}%;top:${request.y * 100}%">${index + 1}</span>`).join('')}`
    : '<p class="empty">No artwork image was added to this review.</p>'
  const notes = review.requests.length
    ? review.requests.map((request, index) => `<article><span class="number">${index + 1}</span><div><h2>Request ${index + 1} <small>${request.status === 'addressed' ? 'Addressed' : 'Open'}</small></h2><p>${escapeHtml(request.note || 'No note yet.')}</p></div></article>`).join('')
    : '<p class="empty">No revision requests yet.</p>'
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Artwork review — ${escapeHtml(review.image.name || 'Review sheet')}</title>
<style>
*{box-sizing:border-box}body{font:16px/1.5 system-ui,sans-serif;color:#272238;max-width:1000px;margin:32px auto;padding:0 24px}h1{margin:0 0 8px;font-size:28px}.subtitle{margin:0 0 24px;color:#625b70}.artwork{position:relative;width:100%;overflow:hidden;background:#f4f1fa;border-radius:12px}.artwork img{display:block;width:100%;height:auto}.pin{position:absolute;display:grid;place-items:center;width:30px;height:30px;transform:translate(-50%,-50%);border:2px solid #fff;border-radius:50%;background:#e85d91;color:#fff;font-weight:700;box-shadow:0 1px 5px #33263a80}.requests{display:grid;gap:10px;margin-top:22px}.requests article{display:flex;gap:12px;align-items:flex-start;padding:14px;border:1px solid #ded9e6;border-radius:10px;break-inside:avoid}.number{display:grid;place-items:center;flex:0 0 28px;height:28px;border-radius:50%;background:#fce0e9;color:#8f3154;font-weight:700}.requests h2{margin:0 0 4px;font-size:16px}.requests h2 small{margin-left:8px;text-transform:capitalize;color:#686176;font-size:12px}.requests p{margin:0;white-space:pre-wrap}.empty{padding:24px;color:#625b70;background:#f7f5fa;border-radius:10px}@media print{body{max-width:none;margin:0;padding:0}.artwork,.requests article{print-color-adjust:exact;-webkit-print-color-adjust:exact}h1{font-size:22px}}
</style></head><body><h1>Artwork review</h1><p class="subtitle">${escapeHtml(review.image.name || 'Review sheet')} · ${review.requests.length} request${review.requests.length === 1 ? '' : 's'}</p><section class="artwork">${image}</section><section class="requests">${notes}</section></body></html>`
}
