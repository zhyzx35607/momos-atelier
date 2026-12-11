export const quoteStorageKey = 'momo-commission-quotes-v1'

export function emptyQuoteDraft() {
  return { currency: 'CNY', items: [], discountCents: 0, depositCents: 0, note: '' }
}

export function amountToCents(value) {
  const text = String(value ?? '').trim()
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text)
  if (!match) return 0
  const cents = BigInt(match[1]) * 100n + BigInt((match[2] || '').padEnd(2, '0') || '0')
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('报价金额超出安全整数范围')
  return Number(cents)
}

function nonnegativeInteger(value) {
  const number = Number(value)
  return Number.isSafeInteger(number) && number >= 0 ? number : 0
}

export function normalizeQuoteDraft(draft) {
  const items = Array.isArray(draft?.items) ? draft.items : []
  return {
    currency: /^[A-Z]{3}$/.test(draft?.currency) ? draft.currency : 'CNY',
    items: items.map((item, index) => ({
      id: typeof item?.id === 'string' && item.id ? item.id : `line-${index + 1}`,
      name: typeof item?.name === 'string' ? item.name : '',
      quantity: nonnegativeInteger(item?.quantity),
      unitPriceCents: nonnegativeInteger(item?.unitPriceCents),
    })),
    discountCents: nonnegativeInteger(draft?.discountCents),
    depositCents: nonnegativeInteger(draft?.depositCents),
    note: typeof draft?.note === 'string' ? draft.note : '',
  }
}

export function calculateQuote(draft) {
  const quote = normalizeQuoteDraft(draft)
  let subtotalCents = 0
  const lines = quote.items.map(item => {
    const amountCents = item.quantity * item.unitPriceCents
    if (!Number.isSafeInteger(amountCents) || !Number.isSafeInteger(subtotalCents + amountCents)) {
      throw new RangeError('报价金额超出安全整数范围')
    }
    subtotalCents += amountCents
    return { ...item, amountCents }
  })
  const discountCents = Math.min(quote.discountCents, subtotalCents)
  const totalCents = subtotalCents - discountCents
  const depositCents = Math.min(quote.depositCents, totalCents)

  return {
    currency: quote.currency,
    lines,
    subtotalCents,
    discountCents,
    totalCents,
    depositCents,
    balanceCents: totalCents - depositCents,
  }
}

function readAll(storage) {
  try {
    const data = JSON.parse(storage.getItem(quoteStorageKey))
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {}
  } catch {
    return {}
  }
}

function recordFor(allQuotes, projectId) {
  const record = allQuotes[projectId]
  return record && typeof record === 'object'
    ? { ...record, versions: Array.isArray(record.versions) ? record.versions : [] }
    : { draft: emptyQuoteDraft(), versions: [], confirmedVersionId: null }
}

function writeRecord(storage, allQuotes, projectId, record) {
  allQuotes[projectId] = record
  storage.setItem(quoteStorageKey, JSON.stringify(allQuotes))
}

export function loadQuoteDraft(projectId, storage = globalThis.localStorage) {
  return normalizeQuoteDraft(recordFor(readAll(storage), projectId).draft)
}

export function saveQuoteDraft(projectId, draft, storage = globalThis.localStorage) {
  const allQuotes = readAll(storage)
  const record = recordFor(allQuotes, projectId)
  record.draft = normalizeQuoteDraft(draft)
  record.versions = Array.isArray(record.versions) ? record.versions : []
  writeRecord(storage, allQuotes, projectId, record)
  return normalizeQuoteDraft(record.draft)
}

export function getQuoteVersions(projectId, storage = globalThis.localStorage) {
  const record = recordFor(readAll(storage), projectId)
  return structuredClone(record.versions.map(version => ({
    ...version,
    status: version.id === record.confirmedVersionId || version.status === 'confirmed'
      ? 'confirmed'
      : version.status || 'pending',
  })))
}

export function generateQuoteVersion(projectId, draft, storage = globalThis.localStorage) {
  const allQuotes = readAll(storage)
  const record = recordFor(allQuotes, projectId)
  const normalized = normalizeQuoteDraft(draft)
  const versions = Array.isArray(record.versions) ? record.versions : []
  const version = {
    id: `quote-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${versions.length + 1}`}`,
    version: versions.length + 1,
    createdAt: new Date().toISOString(),
    status: 'pending',
    draft: normalized,
    calculation: calculateQuote(normalized),
  }
  record.draft = normalized
  record.versions = [...versions, version]
  writeRecord(storage, allQuotes, projectId, record)
  return structuredClone(version)
}

export function confirmQuoteVersion(projectId, versionId, storage = globalThis.localStorage) {
  const allQuotes = readAll(storage)
  const record = recordFor(allQuotes, projectId)
  const selected = record.versions.find(version => version.id === versionId)
  if (!selected) return null

  const confirmedAt = selected.status === 'confirmed' ? selected.confirmedAt || new Date().toISOString() : new Date().toISOString()
  record.versions = record.versions.map(version => {
    if (version.id === versionId) return { ...version, status: 'confirmed', confirmedAt }
    if (version.id === record.confirmedVersionId || version.status === 'confirmed') return { ...version, status: 'replaced' }
    return version
  })
  record.confirmedVersionId = versionId
  writeRecord(storage, allQuotes, projectId, record)
  return structuredClone(record.versions.find(version => version.id === versionId))
}

export function getConfirmedQuote(projectId, storage = globalThis.localStorage) {
  const record = recordFor(readAll(storage), projectId)
  const confirmed = record.versions.find(version => version.id === record.confirmedVersionId)
    || [...record.versions].reverse().find(version => version.status === 'confirmed')
  if (!confirmed) return null
  return structuredClone({ ...confirmed, status: 'confirmed' })
}

export function getQuoteVersion(projectId, versionId, storage = globalThis.localStorage) {
  return getQuoteVersions(projectId, storage).find(version => version.id === versionId) ?? null
}
