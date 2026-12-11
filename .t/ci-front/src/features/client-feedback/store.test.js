import { beforeEach, describe, expect, it } from 'vitest'
import { addProjectFiles, DELIVERY_FILES_KEY } from '../delivery-gallery/store.js'
import { addClientFeedback, CLIENT_FEEDBACK_KEY, countOpenClientFeedback, listClientFeedback, updateClientFeedbackStatus } from './store.js'

describe('client feedback', () => {
  beforeEach(() => localStorage.clear())

  it('stores multiple notes and statuses, and keeps note text after its artwork is removed', () => {
    const projectId = 'commission-smoke'
    addProjectFiles(projectId, [{ id: 'proof-v1', name: '角色草稿.png', type: 'image/png', dataUrl: 'data:image/png;base64,AA==' }])

    const linked = addClientFeedback(projectId, '请把外套改成深蓝色。', 'proof-v1')
    const unlinked = addClientFeedback(projectId, '背景的云朵再少一些。')
    expect(linked).toMatchObject({ artworkId: 'proof-v1', artworkName: '角色草稿.png', status: 'pending' })
    expect(unlinked).toMatchObject({ artworkId: '', status: 'pending' })
    expect(countOpenClientFeedback(projectId)).toBe(2)

    expect(updateClientFeedbackStatus(projectId, linked.id, 'in-progress')).toBe(true)
    expect(updateClientFeedbackStatus(projectId, unlinked.id, 'completed')).toBe(true)
    expect(updateClientFeedbackStatus(projectId, linked.id, 'invalid')).toBe(false)
    expect(countOpenClientFeedback(projectId)).toBe(1)
    expect(listClientFeedback(projectId)).toMatchObject([
      { id: unlinked.id, status: 'completed' },
      { id: linked.id, status: 'in-progress' },
    ])

    localStorage.setItem(DELIVERY_FILES_KEY, JSON.stringify({ [projectId]: [] }))
    expect(listClientFeedback(projectId)[1]).toMatchObject({
      content: '请把外套改成深蓝色。',
      artworkId: 'proof-v1',
      artworkName: '角色草稿.png',
      status: 'in-progress',
    })
    expect(JSON.parse(localStorage.getItem(CLIENT_FEEDBACK_KEY))).toHaveLength(2)
  })
})
