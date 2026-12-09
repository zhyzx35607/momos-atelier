import { reactive } from 'vue'

export const INTAKE_TEMPLATES_STORAGE_SLOT = 'momo-commission-intake-templates-v1'
export const INTAKE_RECORDS_STORAGE_SLOT = 'momo-commission-intake-records-v1'

const defaultQuestions = [
  { id: 'mood', label: '希望画面呈现怎样的氛围？', type: 'textarea', required: true },
  { id: 'details', label: '有哪些必须出现或需要避开的元素？', type: 'textarea', required: false },
]

function readJson(key, fallback, storage = globalThis.localStorage) {
  try {
    return JSON.parse(storage.getItem(key)) ?? fallback
  } catch {
    return fallback
  }
}

function normalizeQuestions(value) {
  if (!Array.isArray(value)) return []
  return value.slice(0, 30).map((question, index) => ({
    id: /^[a-z0-9_-]{1,80}$/i.test(String(question?.id || '')) ? String(question.id) : `question-${index + 1}`,
    label: String(question?.label || '').trim().slice(0, 200),
    type: question?.type === 'text' ? 'text' : 'textarea',
    required: question?.required === true,
  })).filter(question => question.label)
}

function readTemplates(storage = globalThis.localStorage) {
  const value = readJson(INTAKE_TEMPLATES_STORAGE_SLOT, {}, storage)
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(Object.entries(value).map(([type, questions]) => [type, normalizeQuestions(questions)]))
}

function readRecords(storage = globalThis.localStorage) {
  const value = readJson(INTAKE_RECORDS_STORAGE_SLOT, [], storage)
  if (!Array.isArray(value)) return []
  return value.filter(record => record && typeof record.briefId === 'string' && typeof record.token === 'string' && typeof record.editorKey === 'string')
    .map(record => ({
      briefId: record.briefId,
      token: record.token,
      editorKey: record.editorKey,
      questions: normalizeQuestions(record.questions),
      answers: record.answers && typeof record.answers === 'object' ? record.answers : {},
      notes: String(record.notes || ''),
    }))
}

const initialTemplates = (() => { try { return readTemplates() } catch { return {} } })()
const initialRecords = (() => { try { return readRecords() } catch { return [] } })()
const templates = reactive(initialTemplates)
const records = reactive(initialRecords)

export function getQuestionTemplate(artworkType) {
  return normalizeQuestions(templates[String(artworkType || '')] || defaultQuestions)
}

export function saveQuestionTemplate(artworkType, questions, storage = globalThis.localStorage) {
  const type = String(artworkType || '').trim()
  const normalized = normalizeQuestions(questions)
  if (!type || !normalized.length || new Set(normalized.map(question => question.id)).size !== normalized.length) return false
  const next = { ...readTemplates(storage), [type]: normalized }
  try {
    storage.setItem(INTAKE_TEMPLATES_STORAGE_SLOT, JSON.stringify(next))
    Object.keys(templates).forEach(key => { delete templates[key] })
    Object.assign(templates, next)
    return true
  } catch {
    return false
  }
}

export function getIntakeRecord(briefId, storage = globalThis.localStorage) {
  const source = storage === globalThis.localStorage ? records : readRecords(storage)
  return source.find(record => record.briefId === String(briefId || '')) || null
}

export function saveIntakeRecord(record, storage = globalThis.localStorage) {
  if (!record || !record.briefId || !record.token || !record.editorKey) return false
  const source = storage === globalThis.localStorage ? records : readRecords(storage)
  const nextRecord = {
    ...record,
    briefId: String(record.briefId),
    token: String(record.token),
    editorKey: String(record.editorKey),
    questions: normalizeQuestions(record.questions),
    answers: record.answers && typeof record.answers === 'object' ? record.answers : {},
    notes: String(record.notes || ''),
  }
  const next = [nextRecord, ...source.filter(item => item.briefId !== nextRecord.briefId)]
  try {
    storage.setItem(INTAKE_RECORDS_STORAGE_SLOT, JSON.stringify(next))
    if (storage === globalThis.localStorage) records.splice(0, records.length, ...next)
    return true
  } catch {
    return false
  }
}
