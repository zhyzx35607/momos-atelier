import { reactive } from 'vue'
import { renderMarkdown } from './markdown.js'

export const storageKey = 'momo-journal-v2'
const localDraftStoragePrefix = 'momo-journal-local-draft-v1:'

function localDraftKey(id) {
  return `${localDraftStoragePrefix}${id || 'new'}`
}

export function readDraft(id, storage) {
  try {
    const draft = JSON.parse((storage ?? globalThis.localStorage).getItem(localDraftKey(id)))
    if (!draft || typeof draft.title !== 'string' || typeof draft.markdown !== 'string' || typeof draft.wordGoalInput !== 'string') return null
    return { title: draft.title, markdown: draft.markdown, wordGoalInput: draft.wordGoalInput }
  } catch {
    return null
  }
}

export function saveDraft(id, { title, markdown, wordGoalInput }, storage) {
  const draftStorage = storage ?? globalThis.localStorage
  draftStorage.setItem(localDraftKey(id), JSON.stringify({
    title: String(title),
    markdown: String(markdown),
    wordGoalInput: String(wordGoalInput),
  }))
}

export function clearDraft(id, storage) {
  try {
    const draftStorage = storage ?? globalThis.localStorage
    draftStorage.removeItem(localDraftKey(id))
    return true
  } catch {
    return false
  }
}

function normalizeWordGoal(value) {
  return Number.isSafeInteger(value) && value > 0 ? value : null
}

export function countWords(markdown) {
  const visibleText = renderMarkdown(markdown)
    .replace(/<\/?(?:h[1-6]|p|ul|ol|li|blockquote|pre)\b[^>]*>/g, ' ')
    .replace(/<br\s*\/?>/g, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:amp|lt|gt|quot|#39);/g, entity => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" })[entity])
    .replace(/\p{Script=Han}/gu, ' $& ')
  return visibleText.match(/[\p{L}\p{N}]+/gu)?.length ?? 0
}

function createVersion({ title, markdown, date }, number) {
  return { id: String(number), number, title, markdown, date }
}

function isVersion(value) {
  return value && typeof value.id === 'string' && Number.isInteger(value.number) && value.number > 0 &&
    typeof value.title === 'string' && typeof value.markdown === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.date)
}

function normalizeEntry(entry) {
  if (!entry || typeof entry.id !== 'string' || !/^local-[a-z0-9-]+$/.test(entry.id) || !['title', 'markdown', 'date'].every(key => typeof entry[key] === 'string')) return null
  const versions = Array.isArray(entry.versions) ? entry.versions.filter(isVersion).map((version, index) => createVersion(version, index + 1)) : []
  if (!versions.length) versions.push(createVersion(entry, 1))
  return { ...entry, wordGoal: normalizeWordGoal(entry.wordGoal), versions }
}

export function readEntries(storage) {
  try {
    const data = JSON.parse(storage.getItem(storageKey))
    return Array.isArray(data) ? data.map(normalizeEntry).filter(Boolean) : []
  } catch {
    return []
  }
}
let initial = []
try { initial = readEntries(localStorage) } catch { /* storage unavailable */ }
export const entries = reactive(initial)
export function saveEntry({ id, title, markdown, wordGoal }) {
  const existing = entries.findIndex(e => e.id === id)
  const existingEntry = existing < 0 ? null : entries[existing]
  const savedTitle = title.trim()
  const savedWordGoal = wordGoal === undefined ? (existingEntry?.wordGoal ?? null) : normalizeWordGoal(wordGoal)
  const date = new Date().toISOString().slice(0, 10)
  const versions = existingEntry ? [...(existingEntry.versions ?? [])] : []
  const contentChanged = !existingEntry || existingEntry.title !== savedTitle || existingEntry.markdown !== markdown
  if (contentChanged) versions.push(createVersion({ title: savedTitle, markdown, date }, versions.length + 1))
  const entry = {
    ...(existingEntry || {}),
    id: existingEntry?.id ?? 'local-' + (crypto.randomUUID?.() ?? Date.now().toString(36)),
    title: savedTitle,
    markdown,
    wordGoal: savedWordGoal,
    date,
    versions,
  }
  const next = [...entries]
  if (existing < 0) next.unshift(entry)
  else next.splice(existing, 1, entry)
  localStorage.setItem(storageKey, JSON.stringify(next))
  entries.splice(0, entries.length, ...next)
  return entry
}

function changedLineGroups(beforeText, afterText) {
  const beforeLines = beforeText.split('\n')
  const afterLines = afterText.split('\n')
  let prefixLength = 0
  while (prefixLength < beforeLines.length && prefixLength < afterLines.length && beforeLines[prefixLength] === afterLines[prefixLength]) prefixLength++

  let suffixLength = 0
  while (suffixLength < beforeLines.length - prefixLength && suffixLength < afterLines.length - prefixLength && beforeLines[beforeLines.length - suffixLength - 1] === afterLines[afterLines.length - suffixLength - 1]) suffixLength++

  const beforeMiddle = beforeLines.slice(prefixLength, beforeLines.length - suffixLength)
  const afterMiddle = afterLines.slice(prefixLength, afterLines.length - suffixLength)
  if (!beforeMiddle.length && !afterMiddle.length) return []
  if (beforeMiddle.length * afterMiddle.length > 250000) return [{ removed: beforeMiddle, added: afterMiddle }]

  const matrix = Array.from({ length: beforeMiddle.length + 1 }, () => new Uint32Array(afterMiddle.length + 1))
  for (let beforeIndex = beforeMiddle.length - 1; beforeIndex >= 0; beforeIndex--) {
    for (let afterIndex = afterMiddle.length - 1; afterIndex >= 0; afterIndex--) {
      matrix[beforeIndex][afterIndex] = beforeMiddle[beforeIndex] === afterMiddle[afterIndex]
        ? matrix[beforeIndex + 1][afterIndex + 1] + 1
        : Math.max(matrix[beforeIndex + 1][afterIndex], matrix[beforeIndex][afterIndex + 1])
    }
  }

  const groups = []
  let removed = []
  let added = []
  const flush = () => {
    if (removed.length || added.length) groups.push({ removed, added })
    removed = []
    added = []
  }
  let beforeIndex = 0
  let afterIndex = 0
  while (beforeIndex < beforeMiddle.length && afterIndex < afterMiddle.length) {
    if (beforeMiddle[beforeIndex] === afterMiddle[afterIndex]) {
      flush()
      beforeIndex++
      afterIndex++
    } else if (matrix[beforeIndex + 1][afterIndex] >= matrix[beforeIndex][afterIndex + 1]) {
      removed.push(beforeMiddle[beforeIndex++])
    } else {
      added.push(afterMiddle[afterIndex++])
    }
  }
  while (beforeIndex < beforeMiddle.length) removed.push(beforeMiddle[beforeIndex++])
  while (afterIndex < afterMiddle.length) added.push(afterMiddle[afterIndex++])
  flush()
  return groups
}

export function diffVersions(beforeVersion, afterVersion) {
  const diff = { rewritten: [], added: [], deleted: [] }
  if (!beforeVersion || !afterVersion) return diff

  if (beforeVersion.title !== afterVersion.title) {
    if (beforeVersion.title && afterVersion.title) diff.rewritten.push({ field: 'title', from: beforeVersion.title, to: afterVersion.title })
    else if (afterVersion.title) diff.added.push({ field: 'title', text: afterVersion.title })
    else diff.deleted.push({ field: 'title', text: beforeVersion.title })
  }

  for (const group of changedLineGroups(beforeVersion.markdown || '', afterVersion.markdown || '')) {
    const pairedCount = Math.min(group.removed.length, group.added.length)
    for (let index = 0; index < pairedCount; index++) {
      diff.rewritten.push({ field: 'body', from: group.removed[index], to: group.added[index] })
    }
    for (const text of group.added.slice(pairedCount)) diff.added.push({ field: 'body', text })
    for (const text of group.removed.slice(pairedCount)) diff.deleted.push({ field: 'body', text })
  }
  return diff
}

export function journalPost(entry) {
  return {
    ...entry,
    cover: ['#a77ba0', '#6c659f'],
    excerpt: entry.markdown.replace(/[#*`>]/g, '').trim().slice(0, 110),
    tags: [],
  }
}

export function downloadMarkdown(title, markdown) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(new Blob(['# ' + title.replace(/[\r\n]/g, ' ') + '\n\n' + markdown], { type: 'text/markdown;charset=utf-8' }))
  link.href = url
  link.download = (title.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 80) || 'journal') + '.md'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
