import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { works } from '../../data/works.js'
import { createWorkCopy, updateEditableWork, WORK_COPY_STORAGE_KEY } from '../work-duplication/api.js'
import { resolveWorkReference } from './workReference.js'

describe('commission artwork references', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.stubEnv('BASE_URL', '/momos-atelier/')
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('resolves an original artwork with its real title and full gallery link', () => {
    expect(resolveWorkReference(works[0].id)).toEqual({
      id: works[0].id,
      title: works[0].title,
      url: `${window.location.origin}/momos-atelier/#/works?work=${works[0].id}`,
    })
  })

  it('reads the latest saved title rather than the static artwork title', () => {
    updateEditableWork(works[0].id, { title: '已经保存的新标题' })

    expect(resolveWorkReference(works[0].id)?.title).toBe('已经保存的新标题')
  })

  it('references an edited saved copy without substituting its source artwork', () => {
    const copy = createWorkCopy(works[0])
    updateEditableWork(copy.id, { title: '保存的副本参考' })

    expect(resolveWorkReference(copy.id)).toEqual({
      id: copy.id,
      title: '保存的副本参考',
      url: `${window.location.origin}/momos-atelier/#/works?work=${copy.id}`,
    })
  })

  it.each(['/', '/nested/atelier/'])('uses the deployed base path when generating gallery links: %s', (basePath) => {
    vi.stubEnv('BASE_URL', basePath)

    expect(resolveWorkReference(works[0].id)?.url).toBe(`${window.location.origin}${basePath}#/works?work=${works[0].id}`)
  })

  it('encodes saved copy identifiers and ignores any stored URL', () => {
    const copy = createWorkCopy(works[0])
    const savedCopy = { ...copy, id: 'work-copy-中文 & #?/%', url: 'javascript:alert(1)' }
    localStorage.setItem(WORK_COPY_STORAGE_KEY, JSON.stringify([savedCopy]))

    const reference = resolveWorkReference(savedCopy.id)

    expect(reference).toEqual({
      id: savedCopy.id,
      title: savedCopy.title,
      url: `${window.location.origin}/momos-atelier/#/works?work=${encodeURIComponent(savedCopy.id)}`,
    })
    expect(new URLSearchParams(new URL(reference.url).hash.split('?')[1]).get('work')).toBe(savedCopy.id)
  })

  it.each([
    null,
    undefined,
    '',
    ' ',
    42,
    [],
    [works[0].id],
    {},
    { id: works[0].id, title: '伪造标题', url: 'https://example.invalid/' },
    'missing-work',
    'local-artwork-1',
  ])('does not resolve invalid, missing, or temporary artwork identifiers: %j', (workId) => {
    expect(resolveWorkReference(workId)).toBeNull()
  })

  it.each([null, undefined, 42, {}, [], '', ' \n '])('rejects saved copies with invalid titles: %j', (title) => {
    const copy = createWorkCopy(works[0])
    localStorage.setItem(WORK_COPY_STORAGE_KEY, JSON.stringify([{ ...copy, title }]))

    expect(resolveWorkReference(copy.id)).toBeNull()
  })

  it('no longer resolves a copy after its saved data is removed', () => {
    const copy = createWorkCopy(works[0])
    expect(resolveWorkReference(copy.id)).not.toBeNull()
    localStorage.removeItem(WORK_COPY_STORAGE_KEY)

    expect(resolveWorkReference(copy.id)).toBeNull()
  })

  it('returns null instead of throwing for a malformed stored identifier', () => {
    const copy = createWorkCopy(works[0])
    const malformedId = 'work-copy-\ud800'
    localStorage.setItem(WORK_COPY_STORAGE_KEY, JSON.stringify([{ ...copy, id: malformedId }]))

    expect(resolveWorkReference(malformedId)).toBeNull()
  })
})
