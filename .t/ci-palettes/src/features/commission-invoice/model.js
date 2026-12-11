export const invoiceStorageKey = 'momo-commission-invoices-v1'

function readAll(storage) {
  try {
    const records = JSON.parse(storage.getItem(invoiceStorageKey))
    return records && typeof records === 'object' && !Array.isArray(records) ? records : {}
  } catch {
    return {}
  }
}

function safeCents(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0
}

function majorToCents(value) {
  const amount = Number(value)
  if (!Number.isFinite(amount) || amount < 0) return 0
  const cents = Math.round(amount * 100)
  return Number.isSafeInteger(cents) ? cents : 0
}

function localDate(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 10)
}

function invoiceNumber(date = new Date()) {
  const datePart = localDate(date).replaceAll('-', '')
  const randomPart = (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2))
    .replaceAll('-', '').slice(0, 6).toUpperCase()
  return `SK-${datePart}-${randomPart}`
}

function artworkLabel(value) {
  return ({ portrait: '肖像插画', character: '角色插画', scene: '完整场景插画' })[value] || value || '插画委托'
}

function projectLabel(brief) {
  const explicitName = brief?.projectName || brief?.title
  if (explicitName) return explicitName
  const idea = String(brief?.idea || '').trim()
  const firstPhrase = idea
    .replace(/^[^：:]{1,24}[：:]\s*/, '')
    .split(/[，,。；;\n]/, 1)[0]
    .trim()
  return firstPhrase || artworkLabel(brief?.artworkType)
}

function normalizeStages(stages) {
  return Array.isArray(stages) ? stages.map((stage, index) => ({
    id: String(stage?.id || `stage-${index + 1}`),
    name: String(stage?.name || ''),
    date: String(stage?.date || stage?.dueDate || ''),
    description: String(stage?.description || stage?.clientNote || ''),
    status: stage?.status === 'complete' || stage?.status === 'paid' ? 'complete' : 'pending',
  })) : []
}

function normalizeInvoice(invoice = {}) {
  return {
    invoiceNumber: String(invoice.invoiceNumber || ''),
    issueDate: String(invoice.issueDate || ''),
    clientName: String(invoice.clientName || ''),
    clientEmail: String(invoice.clientEmail || ''),
    projectName: String(invoice.projectName || ''),
    projectDescription: String(invoice.projectDescription || ''),
    amountCents: safeCents(invoice.amountCents),
    currency: /^[A-Z]{3}$/.test(invoice.currency || '') ? invoice.currency : 'CNY',
    stages: normalizeStages(invoice.stages),
    paymentNote: String(invoice.paymentNote || ''),
    createdAt: String(invoice.createdAt || ''),
    updatedAt: String(invoice.updatedAt || ''),
  }
}

function amountFromSources(brief, quoteVersion) {
  if (quoteVersion?.calculation && Number.isSafeInteger(quoteVersion.calculation.totalCents)) {
    return safeCents(quoteVersion.calculation.totalCents)
  }
  return majorToCents(brief?.estimate?.total)
}

export function createInvoiceFromCommission(brief, options = {}) {
  const versions = Array.isArray(options.quoteVersions) ? options.quoteVersions : []
  const selectedVersion = versions.at(-1) || options.quoteVersion || null
  const today = options.now instanceof Date ? options.now : options.now ? new Date(options.now) : new Date()
  const projectStages = options.portal?.projectStages
  const stages = Array.isArray(projectStages) && projectStages.length
    ? projectStages
    : options.portal?.milestones
  const currency = selectedVersion?.calculation?.currency || brief?.estimate?.currency || 'CNY'

  return normalizeInvoice({
    invoiceNumber: invoiceNumber(today),
    issueDate: localDate(today),
    clientName: brief?.clientName || brief?.name || '',
    clientEmail: brief?.email || '',
    projectName: projectLabel(brief),
    projectDescription: brief?.idea || '',
    amountCents: amountFromSources(brief, selectedVersion),
    currency,
    stages,
    paymentNote: '',
    createdAt: today.toISOString(),
    updatedAt: today.toISOString(),
  })
}

export function getInvoice(projectId, storage = globalThis.localStorage) {
  const record = readAll(storage)[String(projectId || '')]
  return record && typeof record === 'object' && !Array.isArray(record)
    ? normalizeInvoice(record)
    : null
}

export function saveInvoice(projectId, invoice, storage = globalThis.localStorage) {
  const id = String(projectId || '')
  if (!id) throw new TypeError('委托项目编号不能为空')
  const allInvoices = readAll(storage)
  const normalized = normalizeInvoice(invoice)
  allInvoices[id] = { ...normalized, updatedAt: new Date().toISOString() }
  storage.setItem(invoiceStorageKey, JSON.stringify(allInvoices))
  return normalizeInvoice(allInvoices[id])
}
