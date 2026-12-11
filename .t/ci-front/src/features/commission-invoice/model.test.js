import { beforeEach, describe, expect, it } from 'vitest'
import { createInvoiceFromCommission, getInvoice, invoiceStorageKey, saveInvoice } from './model.js'

describe('委托收款单数据映射', () => {
  beforeEach(() => localStorage.clear())

  it('自动带入最新报价、客户、项目说明和委托阶段', () => {
    const invoice = createInvoiceFromCommission({
      id: 'commission-demo',
      clientName: '小满',
      email: '客户联系邮箱',
      idea: '主题：樱花雨中读书的旅人，暖色调',
      estimate: { total: 800 },
    }, {
      now: new Date('2026-12-10T08:00:00.000Z'),
      quoteVersions: [
        { calculation: { totalCents: 9000, currency: 'CNY' } },
        { calculation: { totalCents: 12550, currency: 'CNY' } },
      ],
      portal: {
        projectStages: [{ id: 'draft', name: '草稿确认', date: '2026-12-18', description: '完成草稿并与客户确认。', status: 'complete' }],
      },
    })

    expect(invoice).toMatchObject({
      invoiceNumber: /^SK-20261210-[A-Z0-9]{6}$/,
      issueDate: '2026-12-10',
      clientName: '小满',
      clientEmail: '客户联系邮箱',
      projectName: '樱花雨中读书的旅人',
      projectDescription: '主题：樱花雨中读书的旅人，暖色调',
      amountCents: 12550,
      currency: 'CNY',
      stages: [{ id: 'draft', name: '草稿确认', date: '2026-12-18', description: '完成草稿并与客户确认。', status: 'complete' }],
      paymentNote: '',
    })
  })

  it('报价版本缺失时使用委托估价，并保存编辑后的收款单', () => {
    const invoice = createInvoiceFromCommission({
      name: '林林',
      title: '头像插画',
      estimate: { total: 88.5, currency: 'CNY' },
    }, {
      now: new Date('2026-12-10T08:00:00.000Z'),
      portal: { milestones: [{ id: 'payment', name: '尾款', dueDate: '2026-12-20', clientNote: '交付前结清', status: 'paid' }] },
    })
    invoice.paymentNote = '请于交付前完成付款。'

    saveInvoice('commission-fallback', invoice)

    expect(getInvoice('commission-fallback')).toMatchObject({
      clientName: '林林',
      projectName: '头像插画',
      amountCents: 8850,
      currency: 'CNY',
      stages: [{ id: 'payment', name: '尾款', date: '2026-12-20', description: '交付前结清', status: 'complete' }],
      paymentNote: '请于交付前完成付款。',
    })
    expect(JSON.parse(localStorage.getItem(invoiceStorageKey))['commission-fallback'].paymentNote)
      .toBe('请于交付前完成付款。')
  })
})
