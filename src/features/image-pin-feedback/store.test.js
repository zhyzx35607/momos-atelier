import { beforeEach, describe, expect, it } from 'vitest'
import { CLIENT_PORTAL_KEY, getPortal, portals, sendQuote } from '../client-portal/store.js'
import { DELIVERY_FILES_KEY, DELIVERIES_KEY, getDelivery, getProjectFiles, saveDelivery } from '../delivery-gallery/store.js'
import {
  addArtworkVersion,
  addRevisionComment,
  addRevisionRequest,
  getRevisionReview,
  listRevisionRequests,
  openRevisionCount,
  setRevisionStatus,
} from './store.js'

const briefId = 'commission-image-feedback'

beforeEach(() => {
  localStorage.removeItem(CLIENT_PORTAL_KEY)
  localStorage.removeItem(DELIVERY_FILES_KEY)
  localStorage.removeItem(DELIVERIES_KEY)
  portals.splice(0, portals.length)
})

describe('positioned feedback store', () => {
  it('keeps project details intact and bounds relative coordinates', () => {
    sendQuote({ id: briefId, clientName: '客户' }, { title: '委托报价', estimate: 300 })
    addArtworkVersion(briefId, { id: 'draft-1', label: '初稿' })

    addRevisionRequest(briefId, 'missing-version', 0.5, 0.5, '不应保存', '客户')
    addRevisionRequest(briefId, 'draft-1', 1.5, -0.25, '调整画面', '客户')

    const review = getRevisionReview(briefId)
    expect(review.requests).toHaveLength(1)
    expect(review.requests[0]).toMatchObject({ versionId: 'draft-1', x: 1, y: 0 })
    expect(getPortal(briefId).quote).toMatchObject({ title: '委托报价', estimate: 300, status: 'sent' })
  })

  it('keeps comments tied to their artwork version and persists replies and completion', () => {
    addArtworkVersion(briefId, { id: 'draft-1', label: '初稿', image: { name: 'draft.png' } })
    addArtworkVersion(briefId, { id: 'draft-2', label: '修订稿', image: { name: 'revision.png' } })

    addRevisionRequest(briefId, 'draft-1', 0.35, 0.72, '调整袖口', '客户')
    addRevisionRequest(briefId, 'draft-2', 0.6, 0.24, '这里加一点高光', '客户')
    let review = getRevisionReview(briefId)
    const firstRequest = review.requests[0]
    addRevisionComment(briefId, firstRequest.id, '已按建议处理', '画师')
    setRevisionStatus(briefId, firstRequest.id, 'resolved')

    review = getRevisionReview(briefId)
    expect(listRevisionRequests(briefId, { versionId: 'draft-2', status: 'open' })).toHaveLength(1)
    expect(listRevisionRequests(briefId, { versionId: 'draft-2' })[0]).toMatchObject({ x: 0.6, y: 0.24, status: 'open' })
    expect(openRevisionCount(review)).toBe(1)
    expect(openRevisionCount(review, 'draft-1')).toBe(0)
    expect(review.requests[0].comments.map(({ text }) => text)).toEqual(['调整袖口', '已按建议处理'])
    expect(JSON.parse(localStorage.getItem(CLIENT_PORTAL_KEY))[0].revisionReview).toEqual(review)
  })

  it('makes saved review versions available for delivery and restores their download data', () => {
    const dataUrl = 'data:image/png;base64,AAECAw=='
    addArtworkVersion(briefId, {
      id: 'final-artwork',
      label: '最终校稿',
      image: { name: 'final.png', type: 'image/png', dataUrl },
    })

    const file = getProjectFiles(briefId).find((item) => item.versionId === 'final-artwork')
    expect(file).toMatchObject({
      id: `revision-${briefId}-final-artwork`,
      name: 'final.png',
      versionLabel: '最终校稿',
      dataUrl,
    })
    expect(getRevisionReview(briefId).versions[0].createdAt).toBe('')

    saveDelivery({ projectId: briefId, published: true, deliverables: [{ ...file, isFinal: true }] })
    expect(getDelivery(briefId).deliverables[0]).toMatchObject({ versionId: 'final-artwork', isFinal: true, dataUrl })
  })
})
