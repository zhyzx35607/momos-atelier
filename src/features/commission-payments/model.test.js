import { beforeEach, describe, expect, it } from 'vitest'
import {
  calculatePaymentSummary,
  deletePaymentEntry,
  getPaymentData,
  parsePaymentAmount,
  paymentStorageKey,
  resolvePaymentBasis,
  savePaymentEntry,
  savePaymentQuoteVersion,
  savePaymentTotal,
} from './model.js'

describe('commission payment model', () => {
  beforeEach(() => localStorage.clear())

  it('uses the latest quote until a version is chosen, without overriding or relinking an agreed total', () => {
    const first = { id: 'v1', calculation: { totalCents: 10000, currency: 'USD' } }
    const latest = { id: 'v2', calculation: { totalCents: 12000, currency: 'EUR' } }
    const versions = [first, latest]
    const initial = getPaymentData('commission-demo')
    expect(resolvePaymentBasis(initial, []).totalCents).toBeNull()
    expect(resolvePaymentBasis(initial, versions)).toMatchObject({ version: latest, totalCents: 12000, currency: 'EUR' })
    const selected = savePaymentQuoteVersion('commission-demo', first.id)
    expect(resolvePaymentBasis(selected, versions)).toMatchObject({ version: first, totalCents: 10000, currency: 'USD' })
    const agreed = savePaymentTotal('commission-demo', 0, 'CNY')
    expect(resolvePaymentBasis(agreed, versions)).toMatchObject({ version: first, totalCents: 0, currency: 'CNY', quoteCurrency: 'USD' })
    const unlinked = savePaymentQuoteVersion('commission-demo', '')
    expect(resolvePaymentBasis(unlinked, versions)).toMatchObject({ version: null, totalCents: 0, currency: 'CNY' })
  })

  it('persists the selected quote and creates, edits, and deletes exact-cent entries', () => {
    expect(getPaymentData('commission-demo').totalCents).toBeNull()
    savePaymentQuoteVersion('commission-demo', 'quote-v1')
    expect(getPaymentData('commission-demo').totalCents).toBeNull()
    savePaymentTotal('commission-demo', 0)
    expect(getPaymentData('commission-demo').totalCents).toBe(0)
    expect(calculatePaymentSummary(0, []).status).toBe('paid')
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

  it('parses decimal amounts into cents without floating-point rounding', () => {
    expect(parsePaymentAmount('0.10')).toBe(10)
    expect(parsePaymentAmount('123.45')).toBe(12345)
    expect(parsePaymentAmount('90071992547409.91')).toBe(Number.MAX_SAFE_INTEGER)
    expect(() => parsePaymentAmount('1.005')).toThrow('金额最多填写两位小数')
    expect(() => parsePaymentAmount('90071992547409.92')).toThrow('金额超出安全范围')
  })

  it('saves a total and corrected deposit/final entries independently of a quote', () => {
    savePaymentTotal('commission-demo', parsePaymentAmount('300'), 'CNY')
    const deposit = savePaymentEntry('commission-demo', {
      date: '2026-12-08', type: 'deposit', amountCents: parsePaymentAmount('100'), note: '定金',
    })
    const mistakenFinal = savePaymentEntry('commission-demo', {
      date: '2026-12-10', type: 'final', amountCents: parsePaymentAmount('180'), note: '尾款',
    })
    savePaymentEntry('commission-demo', { ...mistakenFinal, amountCents: parsePaymentAmount('200') })

    const data = getPaymentData('commission-demo')
    expect(data).toMatchObject({ totalCents: 30000, currency: 'CNY' })
    expect(data.records).toHaveLength(2)
    expect(data.records[1]).toMatchObject({ id: mistakenFinal.id, amountCents: 20000, note: '尾款' })
    expect(calculatePaymentSummary(data.totalCents, data.records)).toMatchObject({
      receivedCents: 30000,
      remainingCents: 0,
      overpaidCents: 0,
      status: 'paid',
    })
    expect(data.records.find(entry => entry.id === deposit.id).amountCents).toBe(10000)
  })

  it('calculates refunds and shows the actual overpayment with no negative balance', () => {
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
      status: 'paid',
    })
    expect(calculatePaymentSummary(
      100000,
      [{ type: 'deposit', amountCents: 10125 }],
    )).toMatchObject({ netReceivedCents: 10125, remainingCents: 89875, overpaidCents: 0, status: 'partial' })
    expect(calculatePaymentSummary(
      100000,
      [{ type: 'deposit', amountCents: 110000 }],
    )).toMatchObject({ remainingCents: 0, overpaidCents: 10000, status: 'paid' })
    expect(calculatePaymentSummary(
      100000,
      [{ type: 'deposit', amountCents: 100000 }, { type: 'refund', amountCents: 25000 }],
    )).toMatchObject({ netReceivedCents: 75000, remainingCents: 25000, overpaidCents: 0, status: 'partial' })
    expect(() => calculatePaymentSummary(
      Number.MAX_SAFE_INTEGER,
      [{ type: 'refund', amountCents: Number.MAX_SAFE_INTEGER }],
    )).toThrow('收款余额超出安全整数范围')
  })
})
