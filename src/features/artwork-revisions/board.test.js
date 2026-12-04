import { describe, expect, it } from 'vitest'
import { addProjectAsset, addRequest, createBoard, exportBundle, exportReviewSheet, importBundle, loadBoard, saveBoard, setAssetDeliverySelection, updateRequest } from './board.js'

function storage() {
  const values = new Map()
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }
}

describe('artwork review board', () => {
  it('clamps pin coordinates and retains them through resizing and local persistence', () => {
    const store = storage()
    const board = addRequest({ ...createBoard(), briefId: 'commission-demo' }, 1.4, -0.2)
    board.image = { name: 'sketch.png', type: 'image/png', dataUrl: 'data:image/png;base64,aGVsbG8=' }
    expect(board.requests[0]).toMatchObject({ x: 1, y: 0, status: 'open' })
    saveBoard(board, store)
    expect(loadBoard(store)).toEqual(board)
  })

  it('round trips an embedded image and editable request in a portable bundle', () => {
    const board = addRequest(createBoard(), 0.24, 0.73)
    board.image = { name: 'momo.png', type: 'image/png', dataUrl: 'data:image/png;base64,aGVsbG8=' }
    const edited = updateRequest(board, board.requests[0].id, { note: 'Soften this edge', status: 'addressed' })
    expect(importBundle(exportBundle(edited))).toEqual(edited)
  })

  it('exports a printable pin sheet and escapes note text', () => {
    const board = addRequest(createBoard(), 0.2, 0.3)
    board.image = { name: 'review.png', type: 'image/png', dataUrl: 'data:image/png;base64,aGVsbG8=' }
    const edited = updateRequest(board, board.requests[0].id, { note: '<script>alert(1)</script>' })
    const html = exportReviewSheet(edited)
    expect(html).toContain('left:20%;top:30%')
    expect(html).toContain('data:image/png;base64,aGVsbG8=')
    expect(html).toContain('&lt;script&gt;')
    expect(html).not.toContain('<script>alert')
  })

  it('keeps generated assets separate from the original and carries delivery selection through storage and bundles', () => {
    const store = storage()
    const original = { name: 'original.png', type: 'image/png', dataUrl: 'data:image/png;base64,b3JpZ2luYWw=' }
    const board = { ...createBoard(), image: original }
    const withPreview = addProjectAsset(board, {
      name: 'original-client-preview.jpg',
      type: 'image/jpeg',
      dataUrl: 'data:image/jpeg;base64,cHJldmlldw==',
      width: 800,
      height: 600,
      sizeBytes: 1234,
    })

    expect(withPreview.image).toEqual(original)
    expect(withPreview.assets[0]).toMatchObject({ name: 'original-client-preview.jpg', width: 800, height: 600, sizeBytes: 1234, selectedForDelivery: true })
    const hidden = setAssetDeliverySelection(withPreview, withPreview.assets[0].id, false)
    saveBoard(hidden, store)
    expect(loadBoard(store)).toEqual(hidden)
    expect(importBundle(exportBundle(hidden))).toEqual(hidden)
  })
})
