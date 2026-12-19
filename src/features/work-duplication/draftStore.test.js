import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { works } from '../../data/works.js'
import { createWorkCopy, getEditableWork, WORK_COPY_STORAGE_KEY, WORK_ORIGINAL_STORAGE_KEY } from './store.js'
import { loadWorkDraft, removeWorkDraft, saveWorkDraft, WORK_DRAFT_STORAGE_PREFIX } from './draftStore.js'

const fields = { title: '未保存的作品', description: '继续创作中的说明', palette: ['#123456', '#abcdef', '#123456'] }

describe('local work drafts', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-19T10:00:00.000Z'))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('keeps original and sibling copy drafts separate by their full work ids', () => {
    const first = createWorkCopy(works[0])
    const second = createWorkCopy(works[0])
    const savedCopies = localStorage.getItem(WORK_COPY_STORAGE_KEY)
    saveWorkDraft(works[0].id, { ...fields, title: '原作草稿' })
    saveWorkDraft(first.id, { ...fields, title: '第一份副本草稿' })
    saveWorkDraft(second.id, { ...fields, title: '第二份副本草稿' })

    expect(loadWorkDraft(works[0].id).title).toBe('原作草稿')
    expect(loadWorkDraft(first.id).title).toBe('第一份副本草稿')
    expect(loadWorkDraft(second.id).title).toBe('第二份副本草稿')
    expect(localStorage.getItem(WORK_COPY_STORAGE_KEY)).toBe(savedCopies)
    expect(localStorage.getItem(WORK_ORIGINAL_STORAGE_KEY)).toBeNull()
    expect(getEditableWork(works[0].id)).toEqual(works[0])
    expect(getEditableWork(first.id)).toEqual(first)
  })

  it('persists exact editable fields and an ISO timestamp across module reloads', async () => {
    const input = { ...fields, palette: [...fields.palette] }
    const saved = saveWorkDraft(works[0].id, input)
    input.palette[0] = '#ffffff'
    vi.resetModules()
    const reloaded = await import('./draftStore.js')

    expect(reloaded.loadWorkDraft(works[0].id)).toEqual({
      ...fields, workId: works[0].id, updatedAt: '2026-12-19T10:00:00.000Z',
    })
    expect(JSON.parse(localStorage.getItem(`${WORK_DRAFT_STORAGE_PREFIX}${works[0].id}`))).toEqual(saved)
  })

  it('preserves blank text, incomplete colors, and repeated palette positions', () => {
    const input = { title: '', description: '', palette: ['', '#12', '#12'] }
    saveWorkDraft(works[0].id, input)
    const restored = loadWorkDraft(works[0].id)
    restored.palette[0] = '#ffffff'

    expect(loadWorkDraft(works[0].id)).toMatchObject(input)
  })

  it('replaces only the matching draft and deletes it without affecting other drafts', () => {
    saveWorkDraft(works[0].id, fields)
    const other = saveWorkDraft(works[1].id, fields)
    saveWorkDraft(works[0].id, { ...fields, title: '更新后的草稿' })

    expect(loadWorkDraft(works[0].id).title).toBe('更新后的草稿')
    expect(removeWorkDraft(works[0].id)).toBe(true)
    expect(loadWorkDraft(works[0].id)).toBeNull()
    expect(loadWorkDraft(works[1].id)).toEqual(other)
    expect(removeWorkDraft('missing-work')).toBe(true)
  })

  it.each([
    'not json', 'null', '[]', '{}',
    JSON.stringify({ ...fields, workId: 'another-work', updatedAt: '2026-12-19T10:00:00.000Z' }),
    JSON.stringify({ ...fields, workId: 'sakura-dream', updatedAt: 'invalid' }),
    JSON.stringify({ ...fields, workId: 'sakura-dream', updatedAt: '2026-12-19' }),
    JSON.stringify({ ...fields, workId: 'sakura-dream', updatedAt: '2026-12-19T10:00:00.000Z', palette: [null] }),
    JSON.stringify({ ...fields, workId: 'sakura-dream', updatedAt: '2026-12-19T10:00:00.000Z', title: 1 }),
    JSON.stringify({ ...fields, workId: 'sakura-dream', updatedAt: '2026-12-19T10:00:00.000Z', description: null }),
  ])('does not restore malformed draft data: %s', (value) => {
    localStorage.setItem(`${WORK_DRAFT_STORAGE_PREFIX}${works[0].id}`, value)

    expect(loadWorkDraft(works[0].id)).toBeNull()
    expect(getEditableWork(works[0].id)).toEqual(works[0])
  })

  it.each([null, {}, { ...fields, palette: [1] }, { ...fields, title: null }])('rejects invalid input without replacing a valid draft: %s', (input) => {
    const saved = saveWorkDraft(works[0].id, fields)

    expect(() => saveWorkDraft(works[0].id, input)).toThrow(TypeError)
    expect(loadWorkDraft(works[0].id)).toEqual(saved)
  })

  it.each(['', ' ', null, undefined])('rejects an invalid work id: %s', (id) => {
    expect(() => saveWorkDraft(id, fields)).toThrow(TypeError)
    expect(() => loadWorkDraft(id)).toThrow(TypeError)
    expect(() => removeWorkDraft(id)).toThrow(TypeError)
  })

  it.each(['getItem', 'setItem', 'removeItem'])('reports blocked storage operations: %s', (method) => {
    const saved = saveWorkDraft(works[0].id, fields)
    const operation = { getItem: loadWorkDraft, setItem: (id) => saveWorkDraft(id, fields), removeItem: removeWorkDraft }[method]
    const blocked = vi.spyOn(Storage.prototype, method).mockImplementation(() => {
      throw new DOMException('Storage access is blocked', 'SecurityError')
    })

    expect(() => operation(works[0].id)).toThrow()
    blocked.mockRestore()
    expect(loadWorkDraft(works[0].id)).toEqual(saved)
  })

  it('reports a blocked localStorage getter and missing storage instead of silently succeeding', () => {
    expect(() => loadWorkDraft(works[0].id, null)).toThrow()
    expect(() => saveWorkDraft(works[0].id, fields, null)).toThrow()
    expect(() => removeWorkDraft(works[0].id, null)).toThrow()
    vi.spyOn(globalThis, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Storage access is blocked', 'SecurityError')
    })

    expect(() => loadWorkDraft(works[0].id)).toThrow()
    expect(() => saveWorkDraft(works[0].id, fields)).toThrow()
    expect(() => removeWorkDraft(works[0].id)).toThrow()
  })
})
