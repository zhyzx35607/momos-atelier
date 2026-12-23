import { getDeliveryStatus, getDaysUntilDelivery } from '../commission-deadlines/model.js'

const textEncoder = new TextEncoder()

export function getCommissionCalendarEntries(briefs, today = new Date()) {
  if (!Array.isArray(briefs)) return []

  return briefs.flatMap(brief => {
    if (!brief || typeof brief.id !== 'string') return []

    const daysUntilDelivery = getDaysUntilDelivery(brief.deliveryDate, today)
    if (daysUntilDelivery === null) return []

    return [{
      id: brief.id,
      clientName: typeof brief.clientName === 'string' && brief.clientName.trim() ? brief.clientName.trim() : '未命名委托',
      deliveryDate: brief.deliveryDate,
      daysUntilDelivery,
      status: getDeliveryStatus(brief.deliveryDate, brief.status === 'completed', today),
    }]
  }).sort((first, second) => first.deliveryDate.localeCompare(second.deliveryDate) || first.clientName.localeCompare(second.clientName, 'zh-CN'))
}

function escapeIcsText(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
}

function formatIcsTimestamp(value) {
  return value.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

function addOneDay(date) {
  const value = new Date(`${date}T00:00:00.000Z`)
  value.setUTCDate(value.getUTCDate() + 1)
  return value.toISOString().slice(0, 10).replace(/-/g, '')
}

function foldIcsLine(line) {
  let folded = ''
  let byteCount = 0

  for (const character of line) {
    const characterBytes = textEncoder.encode(character).length
    if (byteCount + characterBytes > 75) {
      folded += '\r\n '
      byteCount = 1
    }
    folded += character
    byteCount += characterBytes
  }

  return folded
}

export function createCommissionCalendarIcs(entries, selectedIds, now = new Date()) {
  const selected = new Set(selectedIds)
  const events = entries.filter(entry => selected.has(entry.id))
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Momos Atelier//Commission Delivery Calendar//ZH',
    'CALSCALE:GREGORIAN',
    ...events.flatMap(entry => [
      'BEGIN:VEVENT',
      `UID:${encodeURIComponent(entry.id)}@momos-atelier`,
      `DTSTAMP:${formatIcsTimestamp(now)}`,
      `DTSTART;VALUE=DATE:${entry.deliveryDate.replace(/-/g, '')}`,
      `DTEND;VALUE=DATE:${addOneDay(entry.deliveryDate)}`,
      `SUMMARY:${escapeIcsText(`委托交付：${entry.clientName}`)}`,
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ]

  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`
}

export function getCalendarDayKey(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function getCalendarMonthDays(monthDate, entries, today = new Date()) {
  const firstDay = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1)
  const mondayOffset = (firstDay.getDay() + 6) % 7
  const gridStart = new Date(firstDay.getFullYear(), firstDay.getMonth(), 1 - mondayOffset)
  const todayKey = getCalendarDayKey(today)

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + index)
    const key = getCalendarDayKey(date)
    return {
      key,
      day: date.getDate(),
      inMonth: date.getMonth() === monthDate.getMonth(),
      isToday: key === todayKey,
      entries: entries.filter(entry => entry.deliveryDate === key),
    }
  })
}
