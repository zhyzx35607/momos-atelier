export const DELIVERY_FEEDBACK_KEY = 'momo-client-delivery-feedback-v1'

const decisions = new Set(['approved', 'changes-requested'])

function normalizeSubmission(submission = {}) {
  if (!submission || typeof submission !== 'object') return null
  if (!decisions.has(submission.decision)) return null
  return {
    decision: submission.decision,
    feedback: String(submission.feedback || ''),
    submittedAt: String(submission.submittedAt || ''),
  }
}

function normalizeRecord(record = {}) {
  if (!record || typeof record !== 'object') return null
  const projectId = String(record.projectId || '')
  if (!projectId || !decisions.has(record.status)) return null

  const submissions = Array.isArray(record.submissions)
    ? record.submissions.map(normalizeSubmission).filter(Boolean)
    : []

  return {
    projectId,
    status: record.status,
    feedback: String(record.feedback || ''),
    submittedAt: String(record.submittedAt || ''),
    submissions,
  }
}

function readRecords(storage) {
  try {
    const stored = JSON.parse(storage.getItem(DELIVERY_FEEDBACK_KEY) || '[]')
    return Array.isArray(stored) ? stored.map(normalizeRecord).filter(Boolean) : []
  } catch {
    return []
  }
}

export function getDeliveryFeedback(projectId, storage = globalThis.localStorage) {
  const id = String(projectId || '')
  if (!id) return null
  return readRecords(storage).find(record => record.projectId === id) ?? null
}

export function submitDeliveryFeedback({ projectId, decision, feedback = '' } = {}, storage = globalThis.localStorage) {
  const id = String(projectId || '')
  const note = String(feedback || '').trim()
  if (!id || !decisions.has(decision) || (decision === 'changes-requested' && !note)) return null

  const records = readRecords(storage)
  const previous = records.find(record => record.projectId === id)
  const submission = {
    decision,
    feedback: note,
    submittedAt: new Date().toISOString(),
  }
  const updated = {
    projectId: id,
    status: decision,
    feedback: note,
    submittedAt: submission.submittedAt,
    submissions: [...(previous?.submissions || []), submission],
  }
  const next = [updated, ...records.filter(record => record.projectId !== id)]

  try {
    storage.setItem(DELIVERY_FEEDBACK_KEY, JSON.stringify(next))
    return updated
  } catch {
    return null
  }
}
