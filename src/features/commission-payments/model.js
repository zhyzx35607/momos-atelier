export const paymentStorageKey = 'momo-commission-payments-v1'

const paymentTypes = new Set(['deposit', 'milestone', 'final', 'refund'])

function readAll(storage) {
  try {
    const data = JSON.parse(storage.getItem(paymentStorageKey))
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {}
  } catch {
    return {}
  }
}

function writeRecord(storage, allPayments, projectId, record) {
  allPayments[projectId] = record
  storage.setItem(paymentStorageKey, JSON.stringify(allPayments))
}

function recordFor(allPayments, projectId) {
  const record = allPayments[projectId]
  return record && typeof record === 'object' && !Array.isArray(record)
    ? record
    : { quoteVersionId: '', records: [] }
}

function safeCents(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0
}

function normalizeEntry(entry) {
  if (!entry || !paymentTypes.has(entry.type)) throw new TypeError('收款类型无效')
  if (!Number.isSafeInteger(entry.amountCents) || entry.amountCents <= 0) throw new TypeError('金额必须是大于零的整数分')
  return {
    id: typeof entry.id === 'string' && entry.id ? entry.id : `payment-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`}`,
    date: String(entry.date || ''),
    type: entry.type,
    amountCents: entry.amountCents,
    method: String(entry.method || ''),
    note: String(entry.note || ''),
  }
}

export function getPaymentData(projectId, storage = globalThis.localStorage) {
  const record = recordFor(readAll(storage), projectId)
  return {
    quoteVersionId: typeof record.quoteVersionId === 'string' ? record.quoteVersionId : '',
    records: Array.isArray(record.records)
      ? record.records.filter(entry => entry && paymentTypes.has(entry.type) && Number.isSafeInteger(entry.amountCents) && entry.amountCents > 0).map(entry => ({
        id: typeof entry.id === 'string' ? entry.id : '',
        date: String(entry.date || ''),
        type: entry.type,
        amountCents: entry.amountCents,
        method: String(entry.method || ''),
        note: String(entry.note || ''),
      }))
      : [],
  }
}

export function savePaymentQuoteVersion(projectId, versionId, storage = globalThis.localStorage) {
  const allPayments = readAll(storage)
  const record = recordFor(allPayments, projectId)
  record.quoteVersionId = String(versionId || '')
  record.records = Array.isArray(record.records) ? record.records : []
  writeRecord(storage, allPayments, projectId, record)
  return getPaymentData(projectId, storage)
}

export function savePaymentEntry(projectId, entry, storage = globalThis.localStorage) {
  const allPayments = readAll(storage)
  const record = recordFor(allPayments, projectId)
  const records = Array.isArray(record.records) ? record.records : []
  const normalized = normalizeEntry(entry)
  const existingIndex = records.findIndex(item => item.id === normalized.id)
  if (existingIndex === -1) records.push(normalized)
  else records.splice(existingIndex, 1, normalized)
  record.records = records
  record.quoteVersionId = typeof record.quoteVersionId === 'string' ? record.quoteVersionId : ''
  writeRecord(storage, allPayments, projectId, record)
  return { ...normalized }
}

export function deletePaymentEntry(projectId, entryId, storage = globalThis.localStorage) {
  const allPayments = readAll(storage)
  const record = recordFor(allPayments, projectId)
  const records = Array.isArray(record.records) ? record.records : []
  const nextRecords = records.filter(entry => entry.id !== entryId)
  if (nextRecords.length === records.length) return false
  record.records = nextRecords
  record.quoteVersionId = typeof record.quoteVersionId === 'string' ? record.quoteVersionId : ''
  writeRecord(storage, allPayments, projectId, record)
  return true
}

export function calculatePaymentSummary(quoteVersion, records = []) {
  const totalCents = safeCents(quoteVersion?.calculation?.totalCents)
  let receivedCents = 0
  let refundedCents = 0

  for (const entry of records) {
    const amountCents = safeCents(entry?.amountCents)
    if (entry?.type === 'refund') refundedCents += amountCents
    else receivedCents += amountCents
    if (!Number.isSafeInteger(receivedCents) || !Number.isSafeInteger(refundedCents)) {
      throw new RangeError('收款金额超出安全整数范围')
    }
  }

  const netReceivedCents = receivedCents - refundedCents
  const remainingCents = totalCents - netReceivedCents
  return {
    totalCents,
    receivedCents,
    refundedCents,
    netReceivedCents,
    remainingCents,
    overpaidCents: Math.max(0, -remainingCents),
  }
}
