const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000

function parseDateOnly(value) {
  if (typeof value !== 'string') return null

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null

  const [, yearText, monthText, dayText] = match
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  const date = new Date(0)
  date.setUTCHours(0, 0, 0, 0)
  date.setUTCFullYear(year, month - 1, day)

  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null
  }

  return date.getTime() / DAY_IN_MILLISECONDS
}

function getCalendarDay(value) {
  if (typeof value === 'string') return parseDateOnly(value)
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return null
  return Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()) / DAY_IN_MILLISECONDS
}

export function getDaysUntilDelivery(deliveryDate, today = new Date()) {
  const deliveryDay = parseDateOnly(deliveryDate)
  const todayDay = getCalendarDay(today)
  if (deliveryDay === null || todayDay === null) return null
  return deliveryDay - todayDay
}

export function getDeliveryStatus(deliveryDate, completed = false, today = new Date()) {
  if (completed) return 'completed'

  const daysUntilDelivery = getDaysUntilDelivery(deliveryDate, today)
  if (daysUntilDelivery === null) return 'unscheduled'
  if (daysUntilDelivery < 0) return 'overdue'
  if (daysUntilDelivery <= 7) return 'upcoming'
  return 'scheduled'
}
