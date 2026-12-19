import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { works } from '../../data/works.js'
import {
  createWorkBackup,
  parseWorkBackup,
  restoreWorkBackup,
  serializeWorkBackup,
  WORK_BACKUP_FORMAT,
  WORK_BACKUP_VERSION,
  WORK_COPY_STORAGE_KEY,
  WORK_ORIGINAL_STORAGE_KEY,
} from './api.js'
import { WORK_DRAFT_STORAGE_PREFIX } from './draftStore.js'

const exportedAt = '2026-12-19T10:00:00.000Z'

function sampleWork(overrides = {}) {
  return {
    ...works[0],
    sourceId: 'source-work',
    palette: [...works[0].palette],
    tools: [...works[0].tools],
    tags: [...works[0].tags],
    ...overrides,
  }
}

function backupFor(work = sampleWork()) {
  return createWorkBackup(work, { exportedAt })
}

describe('work backups', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('round-trips only approved work fields without changing their values', () => {
    const work = sampleWork()
    const backup = createWorkBackup(work, { exportedAt })
    const serialized = serializeWorkBackup(work, { exportedAt })
    const parsed = parseWorkBackup(serialized)

    expect(backup).toEqual({
      format: WORK_BACKUP_FORMAT,
      version: WORK_BACKUP_VERSION,
      exportedAt,
      work,
    })
    expect(parsed).toEqual(backup)
    expect(parseWorkBackup(serialized).work).toEqual(work)
    expect(serializeWorkBackup(backup)).toBe(serialized)
  })

  it('keeps backup, parsed, and restored values isolated from their inputs', () => {
    const work = sampleWork()
    const backup = createWorkBackup(work, { exportedAt })
    const parsed = parseWorkBackup(JSON.stringify(backup))

    work.palette[0] = '#ffffff'
    backup.work.tools[0] = 'changed in backup'
    parsed.work.tags.push('changed after parse')

    expect(createWorkBackup(sampleWork(), { exportedAt }).work.palette[0]).toBe(works[0].palette[0])
    expect(backup.work.palette[0]).toBe(works[0].palette[0])
    expect(parsed.work.tags).not.toEqual(works[0].tags)
    expect(parseWorkBackup(backup).work).not.toBe(backup.work)
    expect(parseWorkBackup(backup).work.palette).not.toBe(backup.work.palette)
  })

  it('accepts only canonical UTC millisecond timestamps', () => {
    expect(createWorkBackup(sampleWork(), { exportedAt }).exportedAt).toBe(exportedAt)

    for (const value of [
      '2026-12-19T10:00:00Z',
      '2026-12-19T05:00:00.000-05:00',
      '2026-02-30T10:00:00.000Z',
      'not-a-timestamp',
    ]) {
      expect(() => createWorkBackup(sampleWork(), { exportedAt: value })).toThrow(TypeError)
      expect(() => parseWorkBackup(JSON.stringify({ ...backupFor(), exportedAt: value }))).toThrow(TypeError)
    }
  })

  it.each([
    'not json',
    JSON.stringify(null),
    JSON.stringify([]),
    JSON.stringify({}),
    JSON.stringify({ format: 'other', version: 1, exportedAt, work: sampleWork() }),
    JSON.stringify({ format: WORK_BACKUP_FORMAT, version: 2, exportedAt, work: sampleWork() }),
    JSON.stringify({ format: WORK_BACKUP_FORMAT, version: 1, exportedAt }),
    JSON.stringify({ format: WORK_BACKUP_FORMAT, version: 1, exportedAt, work: { ...sampleWork(), title: 1 } }),
    JSON.stringify({ format: WORK_BACKUP_FORMAT, version: 1, exportedAt, work: { ...sampleWork(), palette: ['#fff', 1] } }),
    JSON.stringify({ format: WORK_BACKUP_FORMAT, version: 1, exportedAt, work: { ...sampleWork(), width: null } }),
    JSON.stringify({ format: WORK_BACKUP_FORMAT, version: 1, exportedAt, work: { ...sampleWork(), id: '' } }),
  ])('rejects malformed backup data: %s', (value) => {
    expect(() => parseWorkBackup(value)).toThrow(TypeError)
  })

  it('rejects prototype pollution and excludes unapproved work fields', () => {
    const prototypePollution = JSON.parse(JSON.stringify({ ...backupFor(), work: { ...sampleWork(), __proto__: { polluted: true } } }))
    prototypePollution.work.__proto__ = { polluted: true }
    expect(() => parseWorkBackup(prototypePollution)).toThrow(TypeError)

    const circular = sampleWork()
    circular.extra = circular
    expect(createWorkBackup(circular, { exportedAt }).work).not.toHaveProperty('extra')

    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, undefined, 1n, new Date()]) {
      expect(createWorkBackup(sampleWork({ extra: value }), { exportedAt }).work).not.toHaveProperty('extra')
    }

    const accessor = sampleWork()
    Object.defineProperty(accessor, 'extra', { enumerable: true, get: () => 'not a data property' })
    expect(createWorkBackup(accessor, { exportedAt }).work).not.toHaveProperty('extra')
  })

  it('rejects non-empty temporary image URLs and validates scene, category, and dimensions', () => {
    expect(() => createWorkBackup(sampleWork({ imageUrl: 'blob:temporary-image' }), { exportedAt })).toThrow(TypeError)
    expect(createWorkBackup(sampleWork({ imageUrl: '' }), { exportedAt }).work).not.toHaveProperty('imageUrl')

    for (const override of [
      { sceneId: 'missing-scene' },
      { category: 'unknown' },
      { width: 0 },
      { height: Number.POSITIVE_INFINITY },
    ]) {
      expect(() => createWorkBackup(sampleWork(override), { exportedAt })).toThrow(TypeError)
    }
  })

  it('validates backup creation options', () => {
    expect(() => createWorkBackup(sampleWork(), null)).toThrow(TypeError)
    expect(() => createWorkBackup(sampleWork(), { exportedAt, extra: true })).toThrow(TypeError)
    expect(() => createWorkBackup(sampleWork(), { exportedAt: 'invalid' })).toThrow(TypeError)
  })

  it('copies native arrays using their non-enumerable length property', () => {
    expect(createWorkBackup(sampleWork(), { exportedAt }).work.tools).toEqual(works[0].tools)
  })

  it('restores a new copy while preserving content and source identity', () => {
    const original = sampleWork({ id: 'saved-copy', sourceId: 'original-work', sceneId: 'cloud-tea' })
    const restored = restoreWorkBackup(backupFor(original), localStorage, { idFactory: () => 'restored' })

    expect(restored).toMatchObject({
      ...original,
      id: 'work-copy-restored',
      sourceId: 'original-work',
      sceneId: 'cloud-tea',
    })
    expect(restored.title).toBe(original.title)
    expect(restored).not.toBe(original)
    expect(restored.palette).not.toBe(original.palette)
    expect(JSON.parse(localStorage.getItem(WORK_COPY_STORAGE_KEY))).toEqual([restored])
  })

  it('keeps an existing same-title work when restoring another copy', () => {
    const existing = sampleWork({ id: 'work-copy-existing', title: '云端下午茶' })
    const originalStorage = JSON.stringify([existing])
    localStorage.setItem(WORK_COPY_STORAGE_KEY, originalStorage)
    const restored = restoreWorkBackup(backupFor(sampleWork({ title: existing.title })), localStorage, { idFactory: () => 'same-title' })

    expect(restored).toMatchObject({ id: 'work-copy-same-title', title: existing.title })
    expect(restored.id).not.toBe(existing.id)
    expect(JSON.parse(localStorage.getItem(WORK_COPY_STORAGE_KEY))).toEqual([existing, restored])
    expect(JSON.parse(localStorage.getItem(WORK_COPY_STORAGE_KEY))[0]).toEqual(existing)
    expect(JSON.parse(localStorage.getItem(WORK_COPY_STORAGE_KEY))[0].title).toBe(restored.title)
    expect(localStorage.getItem(WORK_COPY_STORAGE_KEY)).not.toBe(originalStorage)
  })

  it('uses the source work id when a backup came from an original work', () => {
    const original = sampleWork({ id: 'original-work' })
    delete original.sourceId
    const restored = restoreWorkBackup(backupFor(original), localStorage, { idFactory: () => 'from-original' })

    expect(restored).toMatchObject({
      id: 'work-copy-from-original',
      sourceId: 'original-work',
      sceneId: original.sceneId,
    })
  })

  it('skips existing copy ids when restoring', () => {
    localStorage.setItem(WORK_COPY_STORAGE_KEY, JSON.stringify([
      sampleWork({ id: 'work-copy-taken' }),
    ]))
    const idFactory = vi.fn().mockReturnValueOnce('taken').mockReturnValueOnce('available')

    const restored = restoreWorkBackup(backupFor(), localStorage, { idFactory })

    expect(restored.id).toBe('work-copy-available')
    expect(idFactory).toHaveBeenCalledTimes(2)
    expect(JSON.parse(localStorage.getItem(WORK_COPY_STORAGE_KEY)).map((work) => work.id)).toEqual([
      'work-copy-taken',
      'work-copy-available',
    ])
  })

  it('never reuses the imported artwork id when restoring into empty storage', () => {
    const original = sampleWork({ id: 'work-copy-imported' })
    const idFactory = vi.fn().mockReturnValueOnce('imported').mockReturnValueOnce('restored')

    const restored = restoreWorkBackup(backupFor(original), localStorage, { idFactory })

    expect(restored.id).toBe('work-copy-restored')
    expect(restored.id).not.toBe(original.id)
    expect(idFactory).toHaveBeenCalledTimes(2)
  })

  it('does not touch drafts or original overrides during restore', () => {
    const draftKey = `${WORK_DRAFT_STORAGE_PREFIX}${works[0].id}`
    const originalValue = JSON.stringify([{ id: works[0].id, title: 'saved original' }])
    const draftValue = JSON.stringify({ title: 'draft' })
    localStorage.setItem(WORK_ORIGINAL_STORAGE_KEY, originalValue)
    localStorage.setItem(draftKey, draftValue)

    restoreWorkBackup(backupFor(), localStorage, { idFactory: () => 'isolated' })

    expect(localStorage.getItem(WORK_ORIGINAL_STORAGE_KEY)).toBe(originalValue)
    expect(localStorage.getItem(draftKey)).toBe(draftValue)
  })

  it.each([
    'not json',
    '{}',
    JSON.stringify([null]),
    JSON.stringify([{ id: 'work-copy-incomplete', sourceId: 'source-work', sceneId: 'sakura-dream', palette: [], tools: [] }]),
    JSON.stringify([sampleWork({ sceneId: 'missing-scene' })]),
  ])('aborts restore without changing malformed saved copies: %s', (previous) => {
    localStorage.setItem(WORK_COPY_STORAGE_KEY, previous)
    const setItem = vi.spyOn(Storage.prototype, 'setItem')

    expect(() => restoreWorkBackup(backupFor(), localStorage, { idFactory: () => 'must-not-write' })).toThrow()
    expect(setItem).not.toHaveBeenCalled()
    expect(localStorage.getItem(WORK_COPY_STORAGE_KEY)).toBe(previous)
  })

  it('leaves the previous copy storage unchanged when writing fails', () => {
    const previous = JSON.stringify([sampleWork({ id: 'work-copy-existing', sourceId: 'source' })])
    localStorage.setItem(WORK_COPY_STORAGE_KEY, previous)
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key) => {
      if (key === WORK_COPY_STORAGE_KEY) throw new DOMException('Storage is full', 'QuotaExceededError')
    })

    expect(() => restoreWorkBackup(backupFor(), localStorage, { idFactory: () => 'failed' })).toThrow()
    expect(setItem).toHaveBeenCalled()
    expect(localStorage.getItem(WORK_COPY_STORAGE_KEY)).toBe(previous)
  })
})
