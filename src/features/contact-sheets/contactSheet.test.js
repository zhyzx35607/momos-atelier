import { describe, expect, it } from 'vitest'
import { normalizeContactSheetItems, paginateContactSheetItems, reorderContactSheetItems } from './contactSheet.js'

describe('contact sheet model', () => {
  it('keeps numbering continuous across four- and nine-item pages', () => {
    const items = Array.from({ length: 11 }, (_, index) => ({ id: `art-${index + 1}`, title: `作品 ${index + 1}` }))

    expect(paginateContactSheetItems(items, 4).map((page) => page.map(({ number }) => number)))
      .toEqual([[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11]])
    expect(paginateContactSheetItems(items, 9).map((page) => page.map(({ number }) => number)))
      .toEqual([[1, 2, 3, 4, 5, 6, 7, 8, 9], [10, 11]])
  })

  it('reorders a copy and retains editable captions without changing source artwork', () => {
    const original = [{ id: 'one', title: '原作', dataUrl: 'data:image/png;base64,aGVsbG8=' }, { id: 'two', title: '第二张' }]
    const items = normalizeContactSheetItems(original)
    items[0].note = '中文备注'
    const reordered = reorderContactSheetItems(items, 0, 1)

    expect(reordered.map(({ id, number }) => [id, number])).toEqual([['two', undefined], ['one', undefined]])
    expect(reordered[1]).toMatchObject({ title: '原作', note: '中文备注', imageSrc: 'data:image/png;base64,aGVsbG8=' })
    expect(original[0]).not.toHaveProperty('note')
    expect(original[0]).not.toHaveProperty('imageSrc')
  })
})
