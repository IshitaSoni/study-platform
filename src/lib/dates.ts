/**
 * Calendar dates are plain 'YYYY-MM-DD' strings so they never shift with timezones.
 * All arithmetic is done in UTC on whole days.
 */
export type DateString = string

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 86_400_000

export function assertDateString(value: string): void {
  if (!DATE_RE.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new Error(`Invalid date string: ${value}`)
  }
}

function toUtcMs(date: DateString): number {
  assertDateString(date)
  return Date.parse(`${date}T00:00:00Z`)
}

export function addDays(date: DateString, days: number): DateString {
  return new Date(toUtcMs(date) + days * DAY_MS).toISOString().slice(0, 10)
}

/** Whole days from `a` to `b` (positive when `b` is later). */
export function diffDays(a: DateString, b: DateString): number {
  return Math.round((toUtcMs(b) - toUtcMs(a)) / DAY_MS)
}

/** The calendar date of an instant in the given IANA timezone (for example "Asia/Kolkata"). */
export function toLocalDate(instant: Date | string, timeZone: string): DateString {
  const date = typeof instant === 'string' ? new Date(instant) : instant
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const get = (type: string): string => {
    const part = parts.find((p) => p.type === type)
    if (!part) throw new Error(`Could not format date part: ${type}`)
    return part.value
  }
  return `${get('year')}-${get('month')}-${get('day')}`
}

/** Monday of the week containing `date`. */
export function startOfWeek(date: DateString): DateString {
  const weekday = new Date(toUtcMs(date)).getUTCDay() // 0 = Sunday
  return addDays(date, -((weekday + 6) % 7))
}

/** Number of days in a month (month is 1-12). */
export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}
