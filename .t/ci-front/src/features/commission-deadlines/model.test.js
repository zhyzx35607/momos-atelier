import { describe, expect, it } from 'vitest'
import { getDaysUntilDelivery, getDeliveryStatus } from './model.js'

describe('委托交付日期计算', () => {
  const today = new Date(2027, 0, 1, 18, 30)

  it('按本地日历日计算剩余天数，包含跨年日期', () => {
    expect(getDaysUntilDelivery('2027-01-08', today)).toBe(7)
    expect(getDaysUntilDelivery('2026-12-31', today)).toBe(-1)
  })

  it('将今天至第七天归为临近，之后归为已排期', () => {
    expect(getDeliveryStatus('2027-01-01', false, today)).toBe('upcoming')
    expect(getDeliveryStatus('2027-01-08', false, today)).toBe('upcoming')
    expect(getDeliveryStatus('2027-01-09', false, today)).toBe('scheduled')
  })

  it('区分逾期、已完成和未设置日期', () => {
    expect(getDeliveryStatus('2026-12-31', false, today)).toBe('overdue')
    expect(getDeliveryStatus(null, true, today)).toBe('completed')
    expect(getDeliveryStatus(null, false, today)).toBe('unscheduled')
  })

  it('拒绝格式错误或不存在的日期', () => {
    expect(getDaysUntilDelivery('2027-02-29', today)).toBeNull()
    expect(getDaysUntilDelivery('2027/01/02', today)).toBeNull()
    expect(getDeliveryStatus('2027-02-29', false, today)).toBe('unscheduled')
  })
})
