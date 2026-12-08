import { beforeEach, describe, expect, it } from 'vitest'
import {
  calculatePaymentSummary,
  deletePaymentEntry,
  getPaymentData,
  paymentStorageKey,
  savePaymentEntry,
  savePaymentQuoteVersion,
} from './model.js'

describe('commission payment model', () => {
  beforeEach(() => localStorage.clear())

  it('persists the selected quote and creates, edits, and deletes exact-cent entries', () => {
    savePaymentQuoteVersion('commission-demo', 'quote-v1')
    const deposit = savePaymentEntry('commission-demo', {
      date: '2026-12-08', type: 'deposit', amountCents: 12345, method: '银行转账', note: '定金',
    })
    savePaymentEntry('commission-demo', { ...deposit, amountCents: 12005, note: '已核对' })

    expect(getPaymentData('commission-demo')).toMatchObject({
      quoteVersionId: 'quote-v1',
      records: [{ id: deposit.id, amountCents: 12005, note: '已核对' }],
    })
    expect(JSON.parse(localStorage.getItem(paymentStorageKey))['commission-demo'].records).toHaveLength(1)
    expect(deletePaymentEntry('commission-demo', deposit.id)).toBe(true)
    expect(deletePaymentEntry('commission-demo', deposit.id)).toBe(false)
    expect(getPaymentData('commission-demo').records).toEqual([])
  })

  it('calculates refunds and shows overpayment without clamping the remaining balance', () => {
    const summary = calculatePaymentSummary(
      { calculation: { totalCents: 100000 } },
      [
        { type: 'deposit', amountCents: 80000 },
        { type: 'final', amountCents: 30000 },
        { type: 'refund', amountCents: 10000 },
      ],
    )

    expect(summary).toEqual({
      totalCents: 100000,
      receivedCents: 110000,
      refundedCents: 10000,
      netReceivedCents: 100000,
      remainingCents: 0,
      overpaidCents: 0,
    })
    expect(calculatePaymentSummary(
      { calculation: { totalCents: 100000 } },
      [{ type: 'deposit', amountCents: 10125 }],
    )).toMatchObject({ netReceivedCents: 10125, remainingCents: 89875, overpaidCents: 0 })
    expect(calculatePaymentSummary(
      { calculation: { totalCents: 100000 } },
      [{ type: 'deposit', amountCents: 110000 }],
    )).toMatchObject({ remainingCents: -10000, overpaidCents: 10000 })
  })
})
