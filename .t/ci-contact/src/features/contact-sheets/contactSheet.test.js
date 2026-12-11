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

  it('skips unusable source rows and keeps invalid reorder positions unchanged', () => {
    const items = normalizeContactSheetItems([null, { id: 'kept', title: '有效作品' }, undefined, 'invalid'])

    expect(items.map(({ id }) => id)).toEqual(['kept'])
    expect(paginateContactSheetItems(items, 0).map((page) => page.map(({ number }) => number))).toEqual([[1]])
    expect(reorderContactSheetItems(items, -1, 0)).toEqual(items)
    expect(reorderContactSheetItems(items, 0, 0.5)).toEqual(items)
    expect(reorderContactSheetItems(null, 0, 0)).toEqual([])
  })

  it('reorders a copy and retains editable captions without changing source artwork', () => {
    const original = [
      { id: 'one', title: '原作', dataUrl: 'data:image/png;base64,aGVsbG8=' },
      { id: 'two', title: '第二张' },
      { id: 'three', title: '第三张' },
      { id: 'four', title: '第四张' },
      { id: 'five', title: '第五张' },
    ]
    const items = normalizeContactSheetItems(original)
    items[0].note = '中文备注'
    const reordered = reorderContactSheetItems(items, 0, 1)

    expect(reordered.map(({ id, number }) => [id, number])).toEqual([
      ['two', undefined], ['one', undefined], ['three', undefined], ['four', undefined], ['five', undefined],
    ])
    expect(reordered[1]).toMatchObject({ title: '原作', note: '中文备注', imageSrc: 'data:image/png;base64,aGVsbG8=' })
    expect(paginateContactSheetItems(reordered, 4).map((page) => page.map(({ id, number }) => [id, number])))
      .toEqual([[['two', 1], ['one', 2], ['three', 3], ['four', 4]], [['five', 5]]])
    expect(original[0]).not.toHaveProperty('note')
    expect(original[0]).not.toHaveProperty('imageSrc')
  })
})
