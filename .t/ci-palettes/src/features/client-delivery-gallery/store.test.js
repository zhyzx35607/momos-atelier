import { beforeEach, describe, expect, it } from 'vitest'
import { DELIVERY_FEEDBACK_KEY, getDeliveryFeedback, submitDeliveryFeedback } from './store.js'

function createStorage() {
  const values = new Map()
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  }
}

describe('client delivery feedback', () => {
  let storage

  beforeEach(() => {
    storage = createStorage()
  })

  it('records client confirmation against the commission id', () => {
    const result = submitDeliveryFeedback({ projectId: 'commission-17', decision: 'approved' }, storage)

    expect(result).toMatchObject({ projectId: 'commission-17', status: 'approved', feedback: '' })
    expect(getDeliveryFeedback('commission-17', storage)).toEqual(result)
  })

  it('requires a change note and keeps the latest response with its history', () => {
    expect(submitDeliveryFeedback({ projectId: 'commission-17', decision: 'changes-requested' }, storage)).toBeNull()
    submitDeliveryFeedback({ projectId: 'commission-17', decision: 'changes-requested', feedback: '请调整背景颜色。' }, storage)
    const confirmed = submitDeliveryFeedback({ projectId: 'commission-17', decision: 'approved' }, storage)

    expect(confirmed.status).toBe('approved')
    expect(confirmed.submissions).toHaveLength(2)
    expect(confirmed.submissions[0]).toMatchObject({ decision: 'changes-requested', feedback: '请调整背景颜色。' })
    expect(JSON.parse(storage.getItem(DELIVERY_FEEDBACK_KEY))).toEqual([confirmed])
  })
})
