import { artScenes } from '../../data/artScenes.js'
import { WORK_COPY_STORAGE_KEY } from './store.js'

export const WORK_BACKUP_FORMAT = 'momos-work-backup'
export const WORK_BACKUP_VERSION = 1

const REQUIRED_STRING_FIELDS = ['id', 'sceneId', 'title', 'en', 'jp', 'date', 'category', 'desc', 'enDesc', 'jpDesc']
const CATEGORIES = new Set(['portrait', 'scene', 'fantasy', 'animal', 'daily'])
const COLOR = /^#[0-9a-fA-F]{6}$/
const CANONICAL_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

function defaultStorage() {
  try {
    return globalThis.localStorage
  } catch {
    return null
  }
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function invalid(path, message) {
  throw new TypeError(`作品备份字段 ${path} 无效：${message}。`)
}

function assertString(value, path, nonEmpty = false) {
  if (typeof value !== 'string' || (nonEmpty && value.length === 0)) {
    invalid(path, nonEmpty ? '必须是非空字符串' : '必须是字符串')
  }
}

function copyStringArray(value, path, exactLength) {
  if (!Array.isArray(value)) invalid(path, '必须是字符串数组')
  if (exactLength !== undefined && value.length !== exactLength) {
    invalid(path, `必须恰好包含 ${exactLength} 项`)
  }

  const copied = []
  for (let index = 0; index < value.length; index += 1) {
    assertString(value[index], `${path}[${index}]`)
    copied.push(value[index])
  }
  return copied
}

function isCanonicalTimestamp(value) {
  if (typeof value !== 'string' || !CANONICAL_TIMESTAMP.test(value)) return false
  const date = new Date(value)
  return !Number.isNaN(date.getTime()) && date.toISOString() === value
}

function validateWork(value) {
  if (!isPlainObject(value)) invalid('work', '必须是普通对象')
  if (value.imageUrl) invalid('work.imageUrl', '临时图片不能包含在备份中')

  const work = {}
  for (const field of REQUIRED_STRING_FIELDS) {
    assertString(value[field], `work.${field}`, field === 'id' || field === 'sceneId')
    work[field] = value[field]
  }

  if (!CATEGORIES.has(work.category)) invalid('work.category', '分类不受支持')
  if (!Object.hasOwn(artScenes, work.sceneId)) invalid('work.sceneId', '场景不存在')

  work.palette = copyStringArray(value.palette, 'work.palette')
  for (let index = 0; index < work.palette.length; index += 1) {
    if (!COLOR.test(work.palette[index])) invalid(`work.palette[${index}]`, '必须是 #RRGGBB 格式的颜色')
  }
  work.tools = copyStringArray(value.tools, 'work.tools', 3)
  work.tags = copyStringArray(value.tags, 'work.tags')

  for (const field of ['width', 'height']) {
    if (!Number.isFinite(value[field]) || value[field] <= 0) {
      invalid(`work.${field}`, '必须是正数')
    }
    work[field] = value[field]
  }

  if (Object.hasOwn(value, 'sourceId')) {
    assertString(value.sourceId, 'work.sourceId', true)
    work.sourceId = value.sourceId
  }
  return work
}

function validateBackup(value) {
  if (!isPlainObject(value)) invalid('$', '必须是普通对象')

  const { format, version, exportedAt } = value
  if (format !== WORK_BACKUP_FORMAT) invalid('format', `必须是 ${WORK_BACKUP_FORMAT}`)
  if (version !== WORK_BACKUP_VERSION) invalid('version', `当前只支持版本 ${WORK_BACKUP_VERSION}`)
  if (!isCanonicalTimestamp(exportedAt)) invalid('exportedAt', '必须是带毫秒的 UTC ISO 时间')

  return {
    format,
    version,
    exportedAt,
    work: validateWork(value.work),
  }
}

function validateOptions(options, allowed, label) {
  if (!isPlainObject(options)) throw new TypeError(`${label}选项必须是对象。`)
  if (Object.keys(options).some((key) => !allowed.includes(key))) {
    throw new TypeError(`${label}选项包含不支持的字段。`)
  }
}

function readStoredCopies(storage) {
  let raw
  try {
    raw = storage.getItem(WORK_COPY_STORAGE_KEY)
  } catch {
    throw new Error('无法读取已保存的作品副本。')
  }
  if (raw === null || raw === '') return []

  try {
    const copies = JSON.parse(raw)
    if (!Array.isArray(copies)) throw new TypeError()
    for (const work of copies) {
      validateWork(work)
      assertString(work.sourceId, 'sourceId', true)
    }
    return copies
  } catch {
    throw new Error('已保存的作品副本数据无效。')
  }
}

function createWorkCopyId(existingIds, idFactory) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    let generated
    try {
      generated = idFactory
        ? idFactory()
        : globalThis.crypto?.randomUUID?.()
          ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
    } catch {
      throw new Error('无法生成作品副本编号。')
    }
    if (typeof generated === 'string' && generated.length > 0) {
      const id = `work-copy-${generated}`
      if (!existingIds.has(id)) return id
    }
  }
  throw new Error('无法生成唯一的作品副本编号。')
}

export function createWorkBackup(work, options = {}) {
  validateOptions(options, ['exportedAt'], '作品备份')
  const exportedAt = options.exportedAt ?? new Date().toISOString()
  if (!isCanonicalTimestamp(exportedAt)) invalid('exportedAt', '必须是带毫秒的 UTC ISO 时间')
  return {
    format: WORK_BACKUP_FORMAT,
    version: WORK_BACKUP_VERSION,
    exportedAt,
    work: validateWork(work),
  }
}

export function serializeWorkBackup(input, options) {
  const isEnvelope = isPlainObject(input)
    && ['format', 'version', 'exportedAt', 'work'].every((field) => Object.hasOwn(input, field))
  const backup = isEnvelope
    ? validateBackup(input)
    : createWorkBackup(input, options)
  return JSON.stringify(backup)
}

export function parseWorkBackup(input) {
  let value = input
  if (typeof input === 'string') {
    try {
      value = JSON.parse(input)
    } catch {
      throw new TypeError('作品备份必须是有效的 JSON 文件。')
    }
  }
  return validateBackup(value)
}

export function restoreWorkBackup(input, storage = defaultStorage(), options = {}) {
  const backup = parseWorkBackup(input)
  if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
    throw new Error('本机存储不可用。')
  }
  validateOptions(options, ['idFactory'], '作品恢复')

  const { idFactory } = options
  if (idFactory !== undefined && typeof idFactory !== 'function') {
    throw new TypeError('作品恢复选项中的 idFactory 必须是函数。')
  }

  const copies = readStoredCopies(storage)
  const existingIds = new Set([backup.work.id, ...copies.map((work) => work.id)])
  const restored = {
    ...backup.work,
    id: createWorkCopyId(existingIds, idFactory),
    sourceId: backup.work.sourceId || backup.work.id,
  }
  try {
    storage.setItem(WORK_COPY_STORAGE_KEY, JSON.stringify([...copies, restored]))
  } catch {
    throw new Error('无法保存恢复后的作品副本。')
  }
  return restored
}
