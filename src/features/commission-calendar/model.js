import { getDeliveryStatus, getDaysUntilDelivery } from '../commission-deadlines/model.js'

const textEncoder = new TextEncoder()
const dateOnlyPattern = /^(\d{4})-(\d{2})-(\d{2})$/

function parseDateOnly(value) {
  if (typeof value !== 'string' || !dateOnlyPattern.test(value)) return null

  const date = new Date(`${value}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null
  return date
}

function normalizeDateOnly(value) {
  return parseDateOnly(value) ? value : null
}

export function getCommissionCalendarEntries(briefs, today = new Date()) {
  if (!Array.isArray(briefs)) return []

  return briefs.flatMap(brief => {
    if (!brief || typeof brief.id !== 'string' || !brief.id.trim()) return []

    const deliveryDate = normalizeDateOnly(brief.deliveryDate)
    if (!deliveryDate) return []

    const daysUntilDelivery = getDaysUntilDelivery(deliveryDate, today)
    if (daysUntilDelivery === null) return []

    return [{
      id: brief.id,
      clientName: typeof brief.clientName === 'string' && brief.clientName.trim() ? brief.clientName.trim() : '未命名委托',
      deliveryDate,
      daysUntilDelivery,
      status: getDeliveryStatus(deliveryDate, brief.status === 'completed', today),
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
  const value = parseDateOnly(date)
  if (!value) return null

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

export function getCommissionCalendarUid(idOrEntry) {
  const id = typeof idOrEntry === 'string' ? idOrEntry : idOrEntry?.id
  if (typeof id !== 'string' || !id.trim()) return null
  return `${encodeURIComponent(id)}@momos-atelier`
}

function getCalendarSummary(entry) {
  const clientName = typeof entry.clientName === 'string' && entry.clientName.trim() ? entry.clientName.trim() : '未命名委托'
  return `委托交付：${clientName}`
}

export function createCommissionCalendarIcs(entries, selectedIds, now = new Date()) {
  let selected = new Set()
  if (Array.isArray(selectedIds) || selectedIds instanceof Set) {
    try {
      selected = new Set(selectedIds)
    } catch {
      selected = new Set()
    }
  }
  const events = (Array.isArray(entries) ? entries : []).filter(entry => (
    entry
    && selected.has(entry.id)
    && getCommissionCalendarUid(entry)
    && normalizeDateOnly(entry.deliveryDate)
  ))
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Momos Atelier//Commission Delivery Calendar//ZH',
    'CALSCALE:GREGORIAN',
    ...events.flatMap(entry => [
      'BEGIN:VEVENT',
      `UID:${getCommissionCalendarUid(entry)}`,
      `DTSTAMP:${formatIcsTimestamp(now)}`,
      `DTSTART;VALUE=DATE:${entry.deliveryDate.replace(/-/g, '')}`,
      `DTEND;VALUE=DATE:${addOneDay(entry.deliveryDate)}`,
      `SUMMARY:${escapeIcsText(getCalendarSummary(entry))}`,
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
