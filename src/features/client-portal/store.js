import { reactive } from 'vue'
import { normalizeProjectStages } from '../commission-milestones/model.js'

export const CLIENT_PORTAL_KEY = 'momo-client-portals-v1'

function now() {
  return new Date().toISOString()
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `portal-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function numberOrZero(value) {
  const amount = Number(value)
  return Number.isFinite(amount) ? amount : 0
}

function normalizeQuote(quote = {}) {
  const validStatuses = ['draft', 'sent', 'approved', 'change-requested']
  return {
    title: String(quote.title ?? ''),
    scope: String(quote.scope ?? ''),
    estimate: numberOrZero(quote.estimate),
    currency: String(quote.currency || 'USD'),
    deadline: String(quote.deadline ?? ''),
    revisions: numberOrZero(quote.revisions),
    status: validStatuses.includes(quote.status) ? quote.status : 'draft',
    createdAt: String(quote.createdAt ?? ''),
    sentAt: String(quote.sentAt ?? ''),
    decisionAt: String(quote.decisionAt ?? ''),
    changeRequest: String(quote.changeRequest ?? ''),
  }
}

function normalizeMilestone(milestone = {}, index = 0) {
  const statuses = ['pending', 'in-progress', 'paid', 'complete']
  return {
    id: String(milestone.id || `milestone-${index + 1}`),
    name: String(milestone.name ?? ''),
    amount: numberOrZero(milestone.amount),
    currency: String(milestone.currency || 'USD'),
    dueDate: String(milestone.dueDate ?? ''),
    status: statuses.includes(milestone.status) ? milestone.status : 'pending',
    clientNote: String(milestone.clientNote ?? ''),
  }
}

function normalizeActivity(event = {}, index = 0) {
  return {
    id: String(event.id || `activity-${index + 1}`),
    type: String(event.type || 'update'),
    createdAt: String(event.createdAt || now()),
    summary: String(event.summary ?? ''),
    note: String(event.note ?? ''),
    milestoneId: String(event.milestoneId ?? ''),
  }
}

function normalizeBrief(brief = {}) {
  return {
    id: String(brief.id ?? ''),
    clientName: String(brief.clientName ?? brief.name ?? ''),
    idea: String(brief.idea ?? ''),
    artworkType: String(brief.artworkType ?? ''),
    size: String(brief.size ?? ''),
    usage: String(brief.usage ?? ''),
    deadline: String(brief.deadline ?? ''),
  }
}

function normalizeProgressField(value) {
  return typeof value === 'string' ? value : ''
}

function progressFieldValue(patch, existing, field) {
  const hasPatchValue = patch && Object.prototype.hasOwnProperty.call(patch, field)
  return normalizeProgressField(hasPatchValue ? patch[field] : existing?.[field])
}

function normalizePortal(portal = {}) {
  const briefId = String(portal.briefId || portal.brief?.id || '')
  if (!briefId) return null
  return {
    briefId,
    brief: normalizeBrief({ ...portal.brief, id: briefId }),
    quote: normalizeQuote(portal.quote),
    milestones: Array.isArray(portal.milestones) ? portal.milestones.map(normalizeMilestone) : [],
    projectStages: normalizeProjectStages(portal.projectStages),
    currentStage: normalizeProgressField(portal.currentStage),
    progressDescription: normalizeProgressField(portal.progressDescription),
    nextStep: normalizeProgressField(portal.nextStep),
    activity: Array.isArray(portal.activity) ? portal.activity.map(normalizeActivity) : [],
    revisionReview: portal.revisionReview ?? null,
    createdAt: String(portal.createdAt || ''),
    updatedAt: String(portal.updatedAt || ''),
  }
}

export function readPortals(storage = globalThis.localStorage) {
  try {
    const parsed = JSON.parse(storage.getItem(CLIENT_PORTAL_KEY))
    return Array.isArray(parsed) ? parsed.map(normalizePortal).filter(Boolean) : []
  } catch {
    return []
  }
}

let initialPortals = []
try { initialPortals = readPortals() } catch { /* storage unavailable */ }
export const portals = reactive(initialPortals)

function persist(next) {
  localStorage.setItem(CLIENT_PORTAL_KEY, JSON.stringify(next))
  portals.splice(0, portals.length, ...next)
}

function addActivity(portal, type, summary, note = '', milestoneId = '') {
  portal.activity.push({ id: makeId(), type, createdAt: now(), summary, note, milestoneId })
}

export function getPortal(briefId) {
  return portals.find((portal) => portal.briefId === briefId) ?? null
}

export function updatePortal(briefId, patch) {
  const id = String(briefId || '')
  if (!id) return false
  const existing = getPortal(id)
  const patchObject = patch && typeof patch === 'object' ? patch : {}
  const timestamp = now()
  const record = existing
    ? {
      ...existing,
      ...patchObject,
      projectStages: normalizeProjectStages(patchObject.projectStages ?? existing.projectStages),
      currentStage: progressFieldValue(patchObject, existing, 'currentStage'),
      progressDescription: progressFieldValue(patchObject, existing, 'progressDescription'),
      nextStep: progressFieldValue(patchObject, existing, 'nextStep'),
      updatedAt: timestamp,
    }
    : {
      briefId: id,
      brief: normalizeBrief({ id }),
      quote: normalizeQuote(),
      milestones: [],
      projectStages: [],
      currentStage: '',
      progressDescription: '',
      nextStep: '',
      activity: [],
      createdAt: timestamp,
      updatedAt: timestamp,
      ...patchObject,
      projectStages: normalizeProjectStages(patchObject.projectStages),
      currentStage: progressFieldValue(patchObject, null, 'currentStage'),
      progressDescription: progressFieldValue(patchObject, null, 'progressDescription'),
      nextStep: progressFieldValue(patchObject, null, 'nextStep'),
    }
  persist([record, ...portals.filter((portal) => portal.briefId !== id)])
  return record
}

export function sendQuote(brief, quote) {
  const briefSummary = normalizeBrief(brief)
  const existing = getPortal(briefSummary.id)
  const timestamp = now()
  const record = existing
    ? { ...existing, brief: briefSummary }
    : {
      briefId: briefSummary.id,
      brief: briefSummary,
      quote: {},
      milestones: [],
      projectStages: [],
      currentStage: '',
      progressDescription: '',
      nextStep: '',
      activity: [],
      createdAt: timestamp,
    }
  const previousCreatedAt = record.quote?.createdAt || timestamp
  record.quote = {
    ...normalizeQuote(quote),
    status: 'sent',
    createdAt: previousCreatedAt,
    sentAt: timestamp,
    decisionAt: '',
    changeRequest: '',
  }
  record.updatedAt = timestamp
  addActivity(record, 'quote-sent', 'Quote sent')
  persist([record, ...portals.filter((portal) => portal.briefId !== briefSummary.id)])
  return record
}

export function decideQuote(briefId, decision, note = '') {
  if (!['approved', 'change-requested'].includes(decision)) return false
  const existing = getPortal(briefId)
  if (existing?.quote?.status !== 'sent') return false
  const timestamp = now()
  const changeRequest = decision === 'change-requested' ? String(note).trim() : ''
  const record = {
    ...existing,
    quote: { ...existing.quote, status: decision, decisionAt: timestamp, changeRequest },
    activity: [...existing.activity],
    updatedAt: timestamp,
  }
  addActivity(
    record,
    decision === 'approved' ? 'quote-approved' : 'quote-change-requested',
    decision === 'approved' ? 'Quote approved' : 'Change requested',
    changeRequest,
  )
  persist(portals.map((portal) => portal.briefId === briefId ? record : portal))
  return record
}

export function saveMilestones(briefId, milestones) {
  const existing = getPortal(briefId)
  if (!existing) return false
  const nextMilestones = Array.isArray(milestones) ? milestones.map(normalizeMilestone) : []
  const previousById = new Map(existing.milestones.map((milestone) => [milestone.id, milestone]))
  const record = { ...existing, milestones: nextMilestones, activity: [...existing.activity], updatedAt: now() }

  for (const milestone of nextMilestones) {
    const previous = previousById.get(milestone.id)
    if (previous && ['name', 'amount', 'currency', 'dueDate', 'status', 'clientNote'].every((field) => previous[field] === milestone[field])) continue
    addActivity(record, 'milestone-updated', `${milestone.name || 'Milestone'} updated`, milestone.clientNote, milestone.id)
  }

  const nextIds = new Set(nextMilestones.map((milestone) => milestone.id))
  for (const milestone of existing.milestones) {
    if (!nextIds.has(milestone.id)) {
      addActivity(record, 'milestone-removed', `${milestone.name || 'Milestone'} removed`, '', milestone.id)
    }
  }

  persist(portals.map((portal) => portal.briefId === briefId ? record : portal))
  return record
}

export function saveProjectStages(briefId, stages, brief = {}, progress = {}) {
  const id = String(briefId || '')
  if (!id) return false
  const timestamp = now()
  const existing = getPortal(id)
  const progressPatch = progress && typeof progress === 'object' ? progress : {}
  const record = existing
    ? {
      ...existing,
      currentStage: progressFieldValue(progressPatch, existing, 'currentStage'),
      progressDescription: progressFieldValue(progressPatch, existing, 'progressDescription'),
      nextStep: progressFieldValue(progressPatch, existing, 'nextStep'),
      activity: [...existing.activity],
      updatedAt: timestamp,
    }
    : {
      briefId: id,
      brief: normalizeBrief({ ...brief, id }),
      quote: normalizeQuote(),
      milestones: [],
      projectStages: [],
      currentStage: progressFieldValue(progressPatch, null, 'currentStage'),
      progressDescription: progressFieldValue(progressPatch, null, 'progressDescription'),
      nextStep: progressFieldValue(progressPatch, null, 'nextStep'),
      activity: [],
      createdAt: timestamp,
      updatedAt: timestamp,
    }
  const nextStages = normalizeProjectStages(stages)
  const previousStages = existing?.projectStages ?? []
  const previousPositions = new Map(previousStages.map((stage, index) => [stage.id, index]))
  const nextIds = new Set(nextStages.map((stage) => stage.id))
  record.projectStages = nextStages

  nextStages.forEach((stage, index) => {
    const previous = previousStages.find((item) => item.id === stage.id)
    if (previous
      && previousPositions.get(stage.id) === index
      && ['name', 'date', 'description', 'status'].every((field) => previous[field] === stage[field])) return
    addActivity(record, 'project-stage-updated', `${stage.name || 'Project stage'} updated`, stage.description, stage.id)
  })

  for (const stage of previousStages) {
    if (!nextIds.has(stage.id)) {
      addActivity(record, 'project-stage-removed', `${stage.name || 'Project stage'} removed`, '', stage.id)
    }
  }

  persist([record, ...portals.filter((portal) => portal.briefId !== id)])
  return record
}

export function exportReceipt(briefId) {
  const portal = getPortal(briefId)
  if (!portal) return ''
  return JSON.stringify({
    format: 'momos-client-approval-receipt',
    version: 1,
    exportedAt: now(),
    brief: portal.brief,
    quote: portal.quote,
    milestones: portal.milestones,
    activity: portal.activity,
  }, null, 2)
}
