import { describe, expect, it } from 'vitest'
import { createCommissionCalendarIcs, getCalendarMonthDays, getCommissionCalendarEntries, getCommissionCalendarUid } from './model.js'

describe('委托交付日历', () => {
  const today = new Date(2026, 11, 23, 12)

  it('沿用交付期限状态并按日期排序，只返回有效排期', () => {
    const entries = getCommissionCalendarEntries([
      { id: 'soon', clientName: '临近', deliveryDate: '2026-12-25', status: 'accepted' },
      { id: 'late', clientName: '逾期', deliveryDate: '2026-12-20', status: 'accepted' },
      { id: 'done', clientName: '完成', deliveryDate: '2026-12-21', status: 'completed' },
      { id: 'invalid', clientName: '无效', deliveryDate: '2026-02-30' },
      { id: 'none', clientName: '未排期' },
      { id: '   ', clientName: '空白 ID', deliveryDate: '2026-12-27' },
    ], today)

    expect(entries.map(({ id, status }) => [id, status])).toEqual([
      ['late', 'overdue'],
      ['done', 'completed'],
      ['soon', 'upcoming'],
    ])
  })

  it('生成仅含所选委托的兼容全天 ICS，且转义标题文本', () => {
    const entries = getCommissionCalendarEntries([
      { id: 'first', clientName: '小满, 画师;作品', deliveryDate: '2026-12-25', email: 'private@example.test', idea: '不导出这段说明' },
      { id: 'second', clientName: '另一份委托', deliveryDate: '2026-12-26' },
    ], today)
    const ics = createCommissionCalendarIcs(entries, ['first'], new Date('2026-12-23T12:34:56.000Z'))

    expect(ics).toContain('BEGIN:VCALENDAR\r\nVERSION:2.0')
    expect(ics).toContain('DTSTART;VALUE=DATE:20261225\r\nDTEND;VALUE=DATE:20261226')
    expect(ics).toContain('SUMMARY:委托交付：小满\\, 画师\\;作品')
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1)
    expect(ics).not.toContain('另一份委托')
    expect(ics).not.toContain('private@example.test')
    expect(ics).not.toContain('不导出这段说明')
  })

  it('为有效日期生成排他结束日，并保持 UID 与导出时间相互独立', () => {
    const entries = getCommissionCalendarEntries([
      { id: 'stable/id', clientName: '委托', deliveryDate: '2026-12-31' },
      { id: 'invalid', clientName: '无效日期', deliveryDate: '2026-02-30' },
    ], today)
    const first = createCommissionCalendarIcs(entries, new Set(['stable/id']), new Date('2026-12-23T00:00:00.000Z'))
    const second = createCommissionCalendarIcs(entries, ['stable/id'], new Date('2026-12-24T00:00:00.000Z'))

    expect(entries.map(entry => entry.id)).toEqual(['stable/id'])
    expect(getCommissionCalendarUid('stable/id')).toBe('stable%2Fid@momos-atelier')
    expect(getCommissionCalendarUid('   ')).toBeNull()
    expect(first.match(/^UID:.+$/m)?.[0]).toBe(second.match(/^UID:.+$/m)?.[0])
    expect(first).toContain('DTSTAMP:20261223T000000Z')
    expect(second).toContain('DTSTAMP:20261224T000000Z')
    expect(first).toContain('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101')
    expect(first).not.toContain('TZID=')
  })

  it('非法选择输入不会意外选择同名单委托', () => {
    const entries = [{ id: 'x', clientName: '委托', deliveryDate: '2026-12-25' }]

    expect(createCommissionCalendarIcs(entries, 'x')).not.toContain('BEGIN:VEVENT')
    expect(createCommissionCalendarIcs(entries, null)).not.toContain('BEGIN:VEVENT')
  })

  it('生成周一开始的月历格，并标识同月日期事件', () => {
    const entries = getCommissionCalendarEntries([
      { id: 'event', clientName: '委托', deliveryDate: '2026-12-25' },
    ], today)
    const days = getCalendarMonthDays(new Date(2026, 11, 1), entries, today)

    expect(days).toHaveLength(42)
    expect(days[0].key).toBe('2026-11-30')
    expect(days.find(day => day.key === '2026-12-25').entries.map(entry => entry.id)).toEqual(['event'])
    expect(days.find(day => day.isToday).key).toBe('2026-12-23')
  })
})
