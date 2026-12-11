import { getRevisionReview } from '../image-pin-feedback/store.js'

export const DELIVERY_FILES_KEY = 'momo-delivery-files-v1'
export const DELIVERIES_KEY = 'momo-deliveries-v1'
const ARTWORK_REVIEW_KEY = 'momo-artwork-review'

function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `delivery-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function readJson(storage, key, fallback) {
  try {
    const value = storage.getItem(key)
    return value ? JSON.parse(value) : fallback
  } catch {
    return fallback
  }
}

function dataUrlBytes(dataUrl) {
  if (typeof dataUrl !== 'string') return new Uint8Array()
  const comma = dataUrl.indexOf(',')
  if (comma === -1) return new Uint8Array()

  const header = dataUrl.slice(0, comma)
  const payload = dataUrl.slice(comma + 1)
  if (/;base64/i.test(header)) {
    const binary = globalThis.atob(payload.replace(/\s/g, ''))
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
    return bytes
  }

  return new TextEncoder().encode(decodeURIComponent(payload))
}

function normalizeFile(file = {}, index = 0) {
  const id = String(file.id || `file-${index + 1}`)
  const dataUrl = String(file.dataUrl ?? '')
  const measuredSize = dataUrl ? dataUrlBytes(dataUrl).byteLength : 0
  const suppliedSize = Number(file.size)
  return {
    id,
    name: String(file.name || `artwork-${index + 1}`),
    type: String(file.type || 'application/octet-stream'),
    size: Number.isFinite(suppliedSize) && suppliedSize >= 0 ? suppliedSize : measuredSize,
    dataUrl,
    source: String(file.source || 'upload'),
    versionId: String(file.versionId || id),
    versionLabel: String(file.versionLabel || file.versionId || id),
    createdAt: String(file.createdAt || ''),
  }
}

function readUploadedFiles(storage, projectId) {
  const allFiles = readJson(storage, DELIVERY_FILES_KEY, {})
  const files = Array.isArray(allFiles?.[projectId]) ? allFiles[projectId] : []
  return files.map((file, index) => normalizeFile(file, index))
}

function readReviewImage(storage, projectId) {
  const board = readJson(storage, ARTWORK_REVIEW_KEY, null)
  if (board?.briefId !== projectId || !board.image?.dataUrl) return null

  return normalizeFile({
    id: `review-${projectId}`,
    name: board.image.name,
    type: board.image.type,
    dataUrl: board.image.dataUrl,
    source: 'Artwork Review',
  })
}

function readRevisionFiles(storage, projectId) {
  return getRevisionReview(projectId, storage).versions
    .filter((version) => version.image.dataUrl)
    .map((version) => normalizeFile({
      id: `revision-${projectId}-${version.id}`,
      name: version.image.name || version.label,
      type: version.image.type,
      dataUrl: version.image.dataUrl,
      source: 'Artwork Review',
      versionId: version.id,
      versionLabel: version.label,
      createdAt: version.createdAt,
    }))
}

export function getProjectFiles(projectId, storage = globalThis.localStorage) {
  const id = String(projectId || '')
  if (!id) return []

  const files = readUploadedFiles(storage, id)
  const reviewImage = readReviewImage(storage, id)
  if (reviewImage && !files.some((file) => file.id === reviewImage.id)) files.unshift(reviewImage)
  const knownIds = new Set(files.map((file) => file.id))
  for (const revisionFile of readRevisionFiles(storage, id)) {
    if (!knownIds.has(revisionFile.id)) files.push(revisionFile)
  }
  return files
}

export function addProjectFiles(projectId, files, storage = globalThis.localStorage) {
  const id = String(projectId || '')
  if (!id) return []

  const allFiles = readJson(storage, DELIVERY_FILES_KEY, {})
  const projectFiles = Array.isArray(allFiles?.[id]) ? allFiles[id].map((file, index) => normalizeFile(file, index)) : []
  const knownIds = new Set(projectFiles.map((file) => file.id))
  for (const [index, file] of (Array.isArray(files) ? files : []).entries()) {
    const normalized = normalizeFile({ ...file, id: file.id || makeId() }, projectFiles.length + index)
    if (!knownIds.has(normalized.id)) {
      projectFiles.push(normalized)
      knownIds.add(normalized.id)
    }
  }

  storage.setItem(DELIVERY_FILES_KEY, JSON.stringify({ ...allFiles, [id]: projectFiles }))
  return getProjectFiles(id, storage)
}

function normalizeDeliverable(file = {}, index = 0, submittedAt = '') {
  const normalized = normalizeFile(file, index)
  const timestamp = Date.parse(file.submittedAt || submittedAt)
  return {
    id: normalized.id,
    name: normalized.name,
    type: normalized.type,
    size: normalized.size,
    dataUrl: normalized.dataUrl,
    versionId: normalized.versionId,
    versionLabel: normalized.versionLabel,
    title: String(file.title || normalized.name),
    note: String(file.note ?? ''),
    submittedAt: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : '',
    isFinal: file.isFinal === true,
  }
}

function normalizeDelivery(delivery = {}) {
  const projectId = String(delivery.projectId || '')
  if (!projectId) return null
  const timestamp = Date.parse(delivery.updatedAt)
  const updatedAt = Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : new Date().toISOString()
  let finalMarked = false
  const deliverables = (Array.isArray(delivery.deliverables) ? delivery.deliverables : []).map((file, index) => {
    const normalized = normalizeDeliverable(file, index, delivery.published ? updatedAt : '')
    normalized.isFinal = normalized.isFinal && !finalMarked
    if (normalized.isFinal) finalMarked = true
    return normalized
  })
  return {
    projectId,
    shareToken: String(delivery.shareToken || ''),
    editorKey: String(delivery.editorKey || ''),
    title: String(delivery.title || 'Artwork delivery'),
    clientName: String(delivery.clientName ?? ''),
    deliveryDate: String(delivery.deliveryDate ?? ''),
    quoteInfo: String(delivery.quoteInfo ?? ''),
    readOnly: delivery.readOnly === true,
    note: String(delivery.note ?? ''),
    published: Boolean(delivery.published),
    deliverables,
    updatedAt,
  }
}

export function getDelivery(projectId, storage = globalThis.localStorage) {
  const allDeliveries = readJson(storage, DELIVERIES_KEY, {})
  const delivery = normalizeDelivery(allDeliveries?.[String(projectId || '')])
  if (!delivery) return null

  const filesById = new Map(getProjectFiles(delivery.projectId, storage).map((file) => [file.id, file]))
  delivery.deliverables = delivery.deliverables.map((file) => {
    const storedFile = filesById.get(file.id)
    return {
      ...storedFile,
      ...file,
      dataUrl: file.dataUrl || storedFile?.dataUrl || '',
    }
  })
  return delivery
}

export function saveDelivery(delivery, storage = globalThis.localStorage) {
  const normalized = normalizeDelivery({ ...delivery, updatedAt: new Date().toISOString() })
  if (!normalized) throw new Error('A project id is required to save a delivery.')
  addProjectFiles(normalized.projectId, normalized.deliverables, storage)
  const allDeliveries = readJson(storage, DELIVERIES_KEY, {})
  const savedDelivery = {
    ...normalized,
    deliverables: normalized.deliverables.map(({ dataUrl, ...file }) => file),
  }
  storage.setItem(DELIVERIES_KEY, JSON.stringify({ ...allDeliveries, [normalized.projectId]: savedDelivery }))
  return normalized
}

const crcTable = new Uint32Array(256)
for (let value = 0; value < crcTable.length; value += 1) {
  let crc = value
  for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1
  crcTable[value] = crc >>> 0
}

function crc32(bytes) {
  let crc = 0xffffffff
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function safeZipName(name, index) {
  const safe = String(name || '').replace(/[\\/\u0000-\u001f\u007f]/g, '_').trim()
  return safe && safe !== '.' && safe !== '..' ? safe : `artwork-${index + 1}`
}

function dosDateTime(date) {
  const year = Math.max(1980, date.getFullYear())
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2)
  return { dosDate, dosTime }
}

export function createZip(files, archiveName = '') {
  const encoder = new TextEncoder()
  const folder = safeZipName(archiveName, 0)
  const entries = (Array.isArray(files) ? files : []).map((file, index) => {
    const name = safeZipName(file.name, index)
    const path = archiveName ? `${folder}/${name}` : name
    const nameBytes = encoder.encode(path)
    const bytes = dataUrlBytes(file.dataUrl)
    return { nameBytes, bytes, crc: crc32(bytes) }
  })

  const { dosDate, dosTime } = dosDateTime(new Date())
  const localParts = []
  const centralParts = []
  let localOffset = 0

  for (const entry of entries) {
    const localHeader = new Uint8Array(30 + entry.nameBytes.length)
    const localView = new DataView(localHeader.buffer)
    localView.setUint32(0, 0x04034b50, true)
    localView.setUint16(4, 20, true)
    localView.setUint16(6, 0x0800, true)
    localView.setUint16(8, 0, true)
    localView.setUint16(10, dosTime, true)
    localView.setUint16(12, dosDate, true)
    localView.setUint32(14, entry.crc, true)
    localView.setUint32(18, entry.bytes.length, true)
    localView.setUint32(22, entry.bytes.length, true)
    localView.setUint16(26, entry.nameBytes.length, true)
    localHeader.set(entry.nameBytes, 30)
    localParts.push(localHeader, entry.bytes)

    const centralHeader = new Uint8Array(46 + entry.nameBytes.length)
    const centralView = new DataView(centralHeader.buffer)
    centralView.setUint32(0, 0x02014b50, true)
    centralView.setUint16(4, 20, true)
    centralView.setUint16(6, 20, true)
    centralView.setUint16(8, 0x0800, true)
    centralView.setUint16(10, 0, true)
    centralView.setUint16(12, dosTime, true)
    centralView.setUint16(14, dosDate, true)
    centralView.setUint32(16, entry.crc, true)
    centralView.setUint32(20, entry.bytes.length, true)
    centralView.setUint32(24, entry.bytes.length, true)
    centralView.setUint16(28, entry.nameBytes.length, true)
    centralView.setUint32(38, 0, true)
    centralView.setUint32(42, localOffset, true)
    centralHeader.set(entry.nameBytes, 46)
    centralParts.push(centralHeader)
    localOffset += localHeader.length + entry.bytes.length
  }

  const centralSize = centralParts.reduce((size, part) => size + part.length, 0)
  const end = new Uint8Array(22)
  const endView = new DataView(end.buffer)
  endView.setUint32(0, 0x06054b50, true)
  endView.setUint16(8, entries.length, true)
  endView.setUint16(10, entries.length, true)
  endView.setUint32(12, centralSize, true)
  endView.setUint32(16, localOffset, true)

  return new Blob([...localParts, ...centralParts, end], { type: 'application/zip' })
}
