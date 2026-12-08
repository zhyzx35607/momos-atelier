import { beforeEach, describe, expect, it } from 'vitest'
import {
  amountToCents,
  calculateQuote,
  generateQuoteVersion,
  getQuoteVersion,
  getQuoteVersions,
  loadQuoteDraft,
  quoteStorageKey,
  saveQuoteDraft,
} from './model.js'

describe('commission quote model', () => {
  beforeEach(() => localStorage.clear())

  it('calculates item totals, discount, deposit, and balance in exact cents', () => {
    const draft = {
      currency: 'CNY',
      items: [
        { id: 'sketch', name: '草图', quantity: 2, unitPriceCents: amountToCents('12.34') },
        { id: 'color', name: '上色', quantity: 3, unitPriceCents: amountToCents('0.99') },
      ],
      discountCents: amountToCents('1.05'),
      depositCents: amountToCents('0.75'),
    }

    expect(calculateQuote(draft)).toMatchObject({
      subtotalCents: 2765,
      discountCents: 105,
      totalCents: 2660,
      depositCents: 75,
      balanceCents: 2585,
    })
    expect(amountToCents('19.9')).toBe(1990)
  })

  it('accepts the largest exact amount and rejects values beyond safe integer cents', () => {
    expect(amountToCents('90071992547409.91')).toBe(Number.MAX_SAFE_INTEGER)
    expect(() => amountToCents('90071992547409.92')).toThrow(RangeError)
    expect(() => calculateQuote({ items: [{ quantity: 2, unitPriceCents: Number.MAX_SAFE_INTEGER }] })).toThrow(RangeError)
  })

  it('saves the draft and keeps each generated version as its own snapshot', () => {
    const firstDraft = {
      currency: 'CNY',
      items: [{ id: 'sketch', name: '草图', quantity: 1, unitPriceCents: 10000 }],
      discountCents: 500,
      depositCents: 2500,
      note: '三日内确认',
    }
    const first = generateQuoteVersion('commission-demo', firstDraft)
    saveQuoteDraft('commission-demo', { ...firstDraft, note: '已更新草稿' })
    const second = generateQuoteVersion('commission-demo', {
      ...firstDraft,
      items: [{ ...firstDraft.items[0], unitPriceCents: 12000 }],
      discountCents: 1000,
      depositCents: 3000,
      note: '含一次小改',
    })

    expect(loadQuoteDraft('commission-demo').note).toBe('含一次小改')
    expect(getQuoteVersions('commission-demo').map(({ version }) => version)).toEqual([1, 2])
    expect(getQuoteVersion('commission-demo', first.id)).toMatchObject({
      draft: { note: '三日内确认' },
      calculation: { totalCents: 9500, depositCents: 2500, balanceCents: 7000 },
    })
    expect(getQuoteVersion('commission-demo', second.id)).toMatchObject({
      draft: { note: '含一次小改' },
      calculation: { totalCents: 11000, depositCents: 3000, balanceCents: 8000 },
    })
    expect(JSON.parse(localStorage.getItem(quoteStorageKey))['commission-demo'].versions[0].draft.note).toBe('三日内确认')
  })
})
