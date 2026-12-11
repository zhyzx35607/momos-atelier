import { describe, expect, it } from 'vitest'
import { generateQuoteVersion, getConfirmedQuote, quoteStorageKey } from '../commission-quotes/model.js'
import { createApproval, getApprovalByToken, submitApproval } from './store.js'

function memoryStorage() {
  const values = new Map()
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  }
}

describe('commission approval snapshots', () => {
  it('shares only customer-facing details and saves the client response against its quote version', () => {
    const storage = memoryStorage()
    const version = generateQuoteVersion('commission-demo', {
      currency: 'CNY',
      items: [{ id: 'sketch', name: '角色草图', quantity: 1, unitPriceCents: 12000 }],
      discountCents: 1000,
      depositCents: 3000,
      note: '含两次小幅调整',
    }, storage)
    const quoteData = JSON.parse(storage.getItem(quoteStorageKey))
    quoteData['commission-demo'].versions[0].ownerMemo = '画师内部记录'
    quoteData['commission-demo'].versions[0].draft.internalNote = '内部备注'
    quoteData['commission-demo'].versions[0].calculation.ownerMemo = '内部计算说明'
    quoteData['commission-demo'].versions[0].calculation.lines[0].ownerMemo = '内部行备注'
    storage.setItem(quoteStorageKey, JSON.stringify(quoteData))

    const approval = createApproval({
      id: 'commission-demo', clientName: '小林', email: 'private@example.test',
      idea: '月光下的旅行者', references: 'https://example.test/private', ownerNotes: '内部记录',
      artworkType: '插画', size: '中幅', usage: '商业用途', deadline: '八月底',
    }, { title: '月光旅行者方案', description: '使用冷色月光与暖色灯火。', quoteVersionId: version.id }, storage)

    expect(approval.quoteVersion).toEqual({
      id: version.id,
      version: 1,
      createdAt: expect.any(String),
      draft: { note: '含两次小幅调整' },
      calculation: {
        currency: 'CNY',
        lines: [{ id: 'sketch', name: '角色草图', quantity: 1, amountCents: 12000 }],
        subtotalCents: 12000,
        discountCents: 1000,
        totalCents: 11000,
        depositCents: 3000,
      },
    })
    expect(approval.brief).not.toHaveProperty('email')
    expect(approval.brief).not.toHaveProperty('references')
    expect(approval.brief).not.toHaveProperty('ownerNotes')
    expect(submitApproval(approval.token, 'change-requested', '请把背景改成室内。', storage)).toMatchObject({
      briefId: 'commission-demo',
      quoteVersion: { id: version.id },
      status: 'change-requested',
      changeRequest: '请把背景改成室内。',
    })
    expect(getApprovalByToken(approval.token, storage).changeRequest).toBe('请把背景改成室内。')
  })

  it('confirms the approved quote version in the project quote record', () => {
    const storage = memoryStorage()
    const version = generateQuoteVersion('commission-approved', {
      items: [{ id: 'illustration', name: '角色插画', quantity: 1, unitPriceCents: 128000 }],
    }, storage)
    const approval = createApproval({ id: 'commission-approved', clientName: '小满' }, {
      title: '角色插画方案', description: '客户确认版方案说明。', quoteVersionId: version.id,
    }, storage)

    expect(submitApproval(approval.token, 'approved', '', storage)).toMatchObject({ status: 'approved' })
    expect(getConfirmedQuote('commission-approved', storage)).toMatchObject({
      id: version.id,
      status: 'confirmed',
      calculation: { totalCents: 128000 },
    })
  })
})
