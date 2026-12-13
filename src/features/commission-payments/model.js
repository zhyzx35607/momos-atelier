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
    : { quoteVersionId: '', totalCents: null, currency: 'CNY', records: [] }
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

export function parsePaymentAmount(value) {
  const amount = String(value ?? '').trim()
  const match = amount.match(/^(\d+)(?:\.(\d{1,2}))?$/)
  if (!match) throw new TypeError('金额最多填写两位小数')

  const whole = BigInt(match[1])
  const fraction = BigInt((match[2] || '').padEnd(2, '0'))
  const amountCents = whole * 100n + fraction
  if (amountCents > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('金额超出安全范围')
  return Number(amountCents)
}

export function getPaymentData(projectId, storage = globalThis.localStorage) {
  const record = recordFor(readAll(storage), projectId)
  return {
    quoteVersionId: typeof record.quoteVersionId === 'string' ? record.quoteVersionId : '',
    totalCents: Number.isSafeInteger(record.totalCents) && record.totalCents >= 0 ? record.totalCents : null,
    currency: typeof record.currency === 'string' && record.currency ? record.currency : 'CNY',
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

export function resolvePaymentBasis(payment, versions) {
  const hasAgreedTotal = payment.totalCents !== null
  const version = versions.find(item => item.id === payment.quoteVersionId)
    ?? (hasAgreedTotal ? null : versions.at(-1) ?? null)
  const quoteCurrency = version?.calculation?.currency || version?.draft?.currency || 'CNY'
  return {
    version,
    quoteCurrency,
    currency: hasAgreedTotal ? payment.currency : quoteCurrency,
    totalCents: payment.totalCents ?? version?.calculation?.totalCents ?? null,
  }
}

export function savePaymentTotal(projectId, totalCents, currency = 'CNY', storage = globalThis.localStorage) {
  if (!Number.isSafeInteger(totalCents) || totalCents < 0) throw new TypeError('委托总额必须是零或正数的整数分')
  const allPayments = readAll(storage)
  const record = recordFor(allPayments, projectId)
  record.totalCents = totalCents
  record.currency = String(currency || 'CNY')
  record.records = Array.isArray(record.records) ? record.records : []
  writeRecord(storage, allPayments, projectId, record)
  return getPaymentData(projectId, storage)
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
  record.totalCents = Number.isSafeInteger(record.totalCents) && record.totalCents >= 0 ? record.totalCents : null
  record.currency = typeof record.currency === 'string' && record.currency ? record.currency : 'CNY'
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

function getTotalCents(value) {
  if (Number.isSafeInteger(value) && value >= 0) return value
  if (Number.isSafeInteger(value?.totalCents) && value.totalCents >= 0) return value.totalCents
  return safeCents(value?.calculation?.totalCents)
}

export function calculatePaymentSummary(total, records = []) {
  const totalCents = getTotalCents(total)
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
  const balanceDifferenceCents = totalCents - netReceivedCents
  if (!Number.isSafeInteger(balanceDifferenceCents)) {
    throw new RangeError('收款余额超出安全整数范围')
  }
  const remainingCents = Math.max(0, balanceDifferenceCents)
  const overpaidCents = Math.max(0, -balanceDifferenceCents)
  const status = remainingCents === 0 ? 'paid' : netReceivedCents <= 0 ? 'unpaid' : 'partial'
  return {
    totalCents,
    receivedCents,
    refundedCents,
    netReceivedCents,
    remainingCents,
    overpaidCents,
    status,
  }
}
