import { beforeEach, describe, expect, it } from 'vitest'
import {
  CLIENT_SHORTLISTS_KEY,
  getClientShortlist,
  getProjectShortlists,
  saveShortlistDraft,
  submitShortlist,
} from './store.js'

function createStorage() {
  const data = new Map()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  }
}

describe('客户选片清单存储', () => {
  let storage

  beforeEach(() => {
    storage = createStorage()
    storage.removeItem(CLIENT_SHORTLISTS_KEY)
  })

  it('只在匹配画廊入口读取草稿，并保留每次提交的作品版本与备注', () => {
    const firstSelection = [
      { id: 'art-1-v1', name: '月下花园' },
      { id: 'art-2-v3', name: '晨光肖像', versionLabel: '第三版' },
    ]
    saveShortlistDraft({ projectId: 'project-a', galleryId: 'share-a', clientName: '小林', items: firstSelection, note: '偏爱柔和色彩' }, storage)

    expect(getClientShortlist('project-a', 'another-share', storage)).toBeNull()
    expect(getClientShortlist('project-b', 'share-a', storage)).toBeNull()
    expect(getClientShortlist('project-a', 'share-a', storage).draft.items).toHaveLength(2)

    const first = submitShortlist({ projectId: 'project-a', galleryId: 'share-a', clientName: '小林', items: firstSelection, note: '第一轮选片' }, storage)
    saveShortlistDraft({ projectId: 'project-a', galleryId: 'share-a', items: [{ id: 'art-1-v2', name: '月下花园' }], note: '更新后的草稿' }, storage)
    const second = submitShortlist({ projectId: 'project-a', galleryId: 'share-a', items: [{ id: 'art-1-v2', name: '月下花园', versionLabel: '第二版' }], note: '确认新版' }, storage)

    expect(first.items[0]).toMatchObject({ artworkId: 'art-1-v1', versionId: 'art-1-v1' })
    expect(second.items[0]).toMatchObject({ artworkId: 'art-1-v2', versionId: 'art-1-v2', versionLabel: '第二版' })
    expect(getProjectShortlists('project-a', storage)[0].submissions.map((submission) => submission.id)).toEqual([first.id, second.id])
    expect(getClientShortlist('project-a', 'share-a', storage).draft.note).toBe('更新后的草稿')
  })
})
