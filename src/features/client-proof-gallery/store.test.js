import { describe, expect, it } from 'vitest'
import {
  createProofGallery,
  getProofGalleryByProject,
  getProofGalleryByToken,
  getProofGalleryFeedback,
  PROOF_GALLERIES_KEY,
  saveProofGalleryFeedback,
} from './store.js'
import { addProjectFiles } from '../delivery-gallery/store.js'

function createStorage() {
  const values = new Map()
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  }
}

const artwork = {
  id: 'sketch-a',
  name: 'sketch-a.png',
  type: 'image/png',
  size: 4,
  dataUrl: 'data:image/png;base64,AAAA',
  versionLabel: '第一版',
  createdAt: '2026-12-10T12:00:00.000Z',
}

describe('client proof gallery persistence', () => {
  it('looks up galleries by project or token and restores image data after persistence', () => {
    const storage = createStorage()
    addProjectFiles('commission-17', [artwork], storage)
    createProofGallery({
      projectId: 'commission-17',
      token: 'proof-token-17',
      title: '草稿校稿',
      files: [artwork],
    }, storage)

    const persisted = JSON.parse(storage.getItem(PROOF_GALLERIES_KEY))
    expect(persisted[0].files[0]).not.toHaveProperty('dataUrl')
    expect(getProofGalleryByProject('commission-17', storage)).toMatchObject({
      token: 'proof-token-17',
      files: [{ id: artwork.id, dataUrl: artwork.dataUrl }],
    })
    expect(getProofGalleryByToken('proof-token-17', storage)).toMatchObject({
      projectId: 'commission-17',
      files: [{ id: artwork.id, dataUrl: artwork.dataUrl }],
    })
    expect(getProofGalleryByProject('other-commission', storage)).toBeNull()
    expect(getProofGalleryByToken('unknown-token', storage)).toBeNull()
  })

  it('persists the latest feedback and removes it when reset to none', () => {
    const storage = createStorage()
    addProjectFiles('commission-17', [artwork], storage)
    createProofGallery({
      projectId: 'commission-17',
      token: 'proof-token-17',
      files: [artwork],
    }, storage)

    saveProofGalleryFeedback('proof-token-17', artwork.id, 'liked', storage)
    const selected = saveProofGalleryFeedback('proof-token-17', artwork.id, 'selected', storage)

    expect(selected).toMatchObject({ artworkId: artwork.id, status: 'selected' })
    expect(getProofGalleryFeedback('proof-token-17', storage)).toEqual([selected])

    expect(saveProofGalleryFeedback('proof-token-17', artwork.id, 'none', storage)).toBeNull()
    expect(getProofGalleryFeedback('proof-token-17', storage)).toEqual([])
  })
})
