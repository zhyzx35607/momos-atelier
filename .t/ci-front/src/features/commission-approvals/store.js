import { reactive } from 'vue'
import { confirmQuoteVersion, getQuoteVersion } from '../commission-quotes/model.js'

export const COMMISSION_APPROVALS_KEY = 'momo-commission-approvals-v1'

function now() {
  return new Date().toISOString()
}

function makeToken() {
  return globalThis.crypto?.randomUUID?.() ?? `approval-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`
}

function nonnegativeInteger(value) {
  const number = Number(value)
  return Number.isSafeInteger(number) && number >= 0 ? number : 0
}

function snapshotQuoteVersion(value) {
  if (!value || typeof value !== 'object') return null
  const calculation = value.calculation && typeof value.calculation === 'object' ? value.calculation : {}
  const draft = value.draft && typeof value.draft === 'object' ? value.draft : {}
  if (!value.id) return null

  return {
    id: String(value.id),
    version: nonnegativeInteger(value.version),
    createdAt: String(value.createdAt || ''),
    draft: { note: String(draft.note || '') },
    calculation: {
      currency: /^[A-Z]{3}$/.test(calculation.currency) ? calculation.currency : 'CNY',
      lines: Array.isArray(calculation.lines) ? calculation.lines.map((line, index) => ({
        id: String(line?.id || `line-${index + 1}`),
        name: String(line?.name || ''),
        quantity: nonnegativeInteger(line?.quantity),
        amountCents: nonnegativeInteger(line?.amountCents),
      })) : [],
      subtotalCents: nonnegativeInteger(calculation.subtotalCents),
      discountCents: nonnegativeInteger(calculation.discountCents),
      totalCents: nonnegativeInteger(calculation.totalCents),
      depositCents: nonnegativeInteger(calculation.depositCents),
    },
  }
}

function normalizeApproval(value = {}) {
  const status = ['pending', 'approved', 'change-requested', 'expired'].includes(value.status) ? value.status : 'pending'
  const brief = value.brief && typeof value.brief === 'object' ? value.brief : {}
  const solution = value.solution && typeof value.solution === 'object' ? value.solution : {}
  const quoteVersion = snapshotQuoteVersion(value.quoteVersion)
  const token = String(value.token || '')
  const briefId = String(value.briefId || brief.id || '')
  if (!token || !briefId || !quoteVersion?.id) return null

  return {
    token,
    briefId,
    brief: {
      id: briefId,
      clientName: String(brief.clientName || brief.name || ''),
      idea: String(brief.idea || ''),
      artworkType: String(brief.artworkType || ''),
      size: String(brief.size || ''),
      usage: String(brief.usage || ''),
      deadline: String(brief.deadline || ''),
    },
    solution: {
      title: String(solution.title || ''),
      description: String(solution.description || ''),
    },
    quoteVersion,
    status,
    createdAt: String(value.createdAt || ''),
    decisionAt: String(value.decisionAt || ''),
    changeRequest: String(value.changeRequest || ''),
  }
}

export function readApprovals(storage = globalThis.localStorage) {
  try {
    const parsed = JSON.parse(storage.getItem(COMMISSION_APPROVALS_KEY))
    return Array.isArray(parsed) ? parsed.map(normalizeApproval).filter(Boolean) : []
  } catch {
    return []
  }
}

export function syncApprovals(storage = globalThis.localStorage) {
  const next = readApprovals(storage)
  if (storage === globalThis.localStorage) approvals.splice(0, approvals.length, ...next)
  return next
}

let initialApprovals = []
try { initialApprovals = readApprovals() } catch { /* storage unavailable */ }
export const approvals = reactive(initialApprovals)

function persist(next, storage) {
  try {
    storage.setItem(COMMISSION_APPROVALS_KEY, JSON.stringify(next))
    if (storage === globalThis.localStorage) approvals.splice(0, approvals.length, ...next)
    return true
  } catch {
    return false
  }
}

function records(storage) {
  return storage === globalThis.localStorage ? approvals : readApprovals(storage)
}

export function getApprovalsByBrief(briefId, storage = globalThis.localStorage) {
  return records(storage).filter(record => record.briefId === String(briefId || ''))
}

export function getApprovalByBrief(briefId, storage = globalThis.localStorage) {
  return getApprovalsByBrief(briefId, storage)[0] ?? null
}

export function getApprovalByToken(token, storage = globalThis.localStorage) {
  return records(storage).find(record => record.token === String(token || '')) ?? null
}

export function createApproval(brief, solution = {}, storage = globalThis.localStorage) {
  const briefId = String(brief?.id || '')
  const title = String(solution.title || '').trim()
  const description = String(solution.description || '').trim()
  const quoteVersionId = String(solution.quoteVersionId || '')
  if (!briefId || !title || !description || !quoteVersionId) return null

  const quoteVersion = getQuoteVersion(briefId, quoteVersionId, storage)
  if (!quoteVersion) return null

  const record = normalizeApproval({
    token: makeToken(),
    briefId,
    brief,
    solution: { title, description },
    quoteVersion,
    status: 'pending',
    createdAt: now(),
  })
  if (!record) return null
  const next = [record, ...records(storage)]
  return persist(next, storage) ? record : null
}

export function submitApproval(token, decision, note = '', storage = globalThis.localStorage) {
  if (!['approved', 'change-requested'].includes(decision)) return null
  const current = getApprovalByToken(token, storage)
  if (!current || current.status !== 'pending') return null

  const changeRequest = String(note).trim()
  if (decision === 'change-requested' && !changeRequest) return null
  const updated = { ...current, status: decision, decisionAt: now(), changeRequest: decision === 'change-requested' ? changeRequest : '' }
  return saveApproval(updated, storage)
}

export function saveApproval(value, storage = globalThis.localStorage) {
  const approval = normalizeApproval(value)
  if (!approval) return null
  const next = [approval, ...records(storage).filter(record => record.token !== approval.token)]
  if (!persist(next, storage)) return null
  if (approval.status === 'approved') confirmQuoteVersion(approval.briefId, approval.quoteVersion.id, storage)
  return approval
}

export function removeApproval(token, storage = globalThis.localStorage) {
  const next = records(storage).filter(record => record.token !== String(token || ''))
  return persist(next, storage)
}
