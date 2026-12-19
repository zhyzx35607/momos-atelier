import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { works } from '../../data/works.js'
import { createWorkCopy, loadWorkCopies, updateWorkCopy, WORK_COPY_STORAGE_KEY } from './api.js'

describe('work copies', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('creates an independent copy without changing the source or its palette', () => {
    const source = works[0]
    const original = JSON.stringify(source)
    const copy = createWorkCopy(source)
    const savedTitle = copy.title

    expect(copy.id).not.toBe(source.id)
    expect(copy.title).toContain(source.title)
    expect(copy).toMatchObject({
      sourceId: source.id,
      sceneId: source.sceneId || source.id,
      desc: source.desc,
      palette: source.palette,
    })
    expect(copy.palette).not.toBe(source.palette)

    copy.title = 'Unsaved title'
    copy.desc = 'Unsaved description'
    copy.palette[0] = '#123456'

    expect(JSON.stringify(source)).toBe(original)
    expect(loadWorkCopies()[0]).toMatchObject({ title: savedTitle, desc: source.desc, palette: source.palette })
  })

  it('gives repeated copies of the same source different identities', () => {
    const first = createWorkCopy(works[0])
    const second = createWorkCopy(works[0])

    expect(second.id).not.toBe(first.id)
    expect(loadWorkCopies().map((copy) => copy.id)).toEqual([first.id, second.id])
  })

  it('updates the saved copy in place and leaves other copies and the source unchanged', () => {
    const source = works[0]
    const original = JSON.stringify(source)
    const first = createWorkCopy(source)
    const second = createWorkCopy(source)
    const changes = { title: '蓝色樱花', desc: '一份独立保存的作品副本。', palette: ['#123456', '#abcdef'] }

    const updated = updateWorkCopy(first.id, changes)

    expect(updated).toMatchObject({ ...changes, id: first.id, sourceId: first.sourceId, sceneId: first.sceneId })
    expect(loadWorkCopies()).toEqual([updated, second])
    changes.palette[0] = '#ffffff'
    expect(loadWorkCopies()[0].palette).toEqual(['#123456', '#abcdef'])
    expect(JSON.stringify(source)).toBe(original)
  })

  it('preserves repeated palette slots and their order when copying, saving, and reloading', async () => {
    const originalPalette = ['#123456', '#abcdef', '#123456', '#fedcba', '#abcdef']
    const source = { ...works[0], palette: [...originalPalette] }
    const copy = createWorkCopy(source)

    expect(copy.palette).toEqual(originalPalette)
    expect(loadWorkCopies()[0].palette).toEqual(originalPalette)

    const editedPalette = ['#abcdef', '#abcdef', '#fedcba', '#123456', '#123456']
    const updated = updateWorkCopy(copy.id, { palette: editedPalette })

    expect(updated.palette).toEqual(editedPalette)
    vi.resetModules()
    const reloaded = await import('./api.js')

    expect(reloaded.loadWorkCopies()[0].palette).toEqual(editedPalette)
    expect(source.palette).toEqual(originalPalette)
  })

  it('restores edited copies from local storage after a module reload', async () => {
    const copy = createWorkCopy(works[0])
    const updated = updateWorkCopy(copy.id, { title: 'Saved title', desc: 'Saved description', palette: ['#123456'] })

    expect(JSON.parse(localStorage.getItem(WORK_COPY_STORAGE_KEY))).toEqual([updated])
    vi.resetModules()
    const reloaded = await import('./api.js')

    expect(reloaded.loadWorkCopies()).toEqual([updated])
  })

  it('does not turn a missing-copy update into a new copy', () => {
    const copy = createWorkCopy(works[0])

    expect(updateWorkCopy('missing-copy', { title: 'Not a new copy' })).toBeNull()
    expect(loadWorkCopies()).toEqual([copy])
  })

  it.each(['not json', '{}', 'null'])('ignores malformed saved data: %s', (value) => {
    localStorage.setItem(WORK_COPY_STORAGE_KEY, value)

    expect(loadWorkCopies()).toEqual([])
  })

  it('loads an empty gallery extension when storage access is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Storage access is blocked', 'SecurityError')
    })

    expect(loadWorkCopies()).toEqual([])
  })

  it('reports a storage write failure rather than pretending a copy was saved', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage is full', 'QuotaExceededError')
    })

    expect(() => createWorkCopy(works[0])).toThrow()
    expect(loadWorkCopies()).toEqual([])
  })
})
