import { addDays, daysInMonth, type DateString } from '../../lib/dates'

/**
 * Streak maths. Pure functions over per-day records.
 * - A study day is a day with a completed video or a taken quiz.
 * - Rest days and freeze days keep a streak alive but do not add to it.
 * - If today has no record yet, the streak is counted up to yesterday (a grace period),
 *   so it does not show 0 first thing in the morning.
 * - Days when no plan was active (every plan paused or finished) are never missed: they
 *   keep a streak alive like a rest day. Pass `isPlanDay` (see features/plans/timeline.ts);
 *   without it every day counts, as before.
 * Dates must already be in the student's own timezone (see toLocalDate in lib/dates).
 */

/** True if some plan was active on the day, so the day can be missed. */
export type IsPlanDay = (day: DateString) => boolean

export type Activity = 'video' | 'quiz' | 'rest' | 'freeze'

export interface StreakRecord {
  day: DateString
  activity: Activity
}

export interface StreakSummary {
  current: number
  longest: number
  studiedToday: boolean
  totalStudyDays: number
}

/** 'off': no plan was active that day (paused or finished), so it is not missed. */
export type DayStatus = 'studied' | 'rest' | 'freeze' | 'missed' | 'off' | 'today' | 'future' | 'empty'

const isStudy = (activity: Activity): boolean => activity === 'video' || activity === 'quiz'

/** One activity per day; a study activity wins over rest/freeze. Future records are ignored. */
export function toDayMap(records: StreakRecord[], today: DateString): Map<DateString, Activity> {
  const map = new Map<DateString, Activity>()
  for (const record of records) {
    if (record.day > today) continue
    const existing = map.get(record.day)
    if (existing === undefined || (!isStudy(existing) && isStudy(record.activity))) {
      map.set(record.day, record.activity)
    }
  }
  return map
}

export function computeStreaks(
  records: StreakRecord[],
  today: DateString,
  isPlanDay?: IsPlanDay,
): StreakSummary {
  const map = toDayMap(records, today)
  const days = [...map.keys()].sort()
  const isOff = (day: DateString) => isPlanDay !== undefined && !isPlanDay(day)
  const totalStudyDays = days.filter((d) => isStudy(map.get(d) as Activity)).length

  let current = 0
  let cursor = map.has(today) ? today : addDays(today, -1)
  for (;;) {
    const activity = map.get(cursor)
    if (activity === undefined) {
      // A day with no plan bridges the gap, back to the first record at most.
      if (days.length > 0 && cursor > days[0] && isOff(cursor)) {
        cursor = addDays(cursor, -1)
        continue
      }
      break
    }
    if (isStudy(activity)) current += 1
    cursor = addDays(cursor, -1)
  }

  let longest = 0
  if (days.length > 0) {
    const last = days[days.length - 1]
    let run = 0
    for (let d = days[0]; d <= last; d = addDays(d, 1)) {
      const activity = map.get(d)
      if (activity === undefined) {
        if (!isOff(d)) run = 0
      }
      else if (isStudy(activity)) {
        run += 1
        longest = Math.max(longest, run)
      }
    }
  }

  const todayActivity = map.get(today)
  return {
    current,
    longest,
    studiedToday: todayActivity !== undefined && isStudy(todayActivity),
    totalStudyDays,
  }
}

export function dayStatus(
  day: DateString,
  today: DateString,
  map: Map<DateString, Activity>,
  firstDay: DateString | null,
  isPlanDay?: IsPlanDay,
): DayStatus {
  const activity = map.get(day)
  if (activity === 'video' || activity === 'quiz') return 'studied'
  if (activity !== undefined) return activity
  if (day > today) return 'future'
  if (day === today) return 'today'
  if (firstDay === null || day < firstDay) return 'empty'
  if (isPlanDay !== undefined && !isPlanDay(day)) return 'off'
  return 'missed'
}

/** Status of every day in a calendar month (month is 1-12), for the streak calendar UI. */
export function monthStatuses(
  records: StreakRecord[],
  year: number,
  month: number,
  today: DateString,
  isPlanDay?: IsPlanDay,
): { day: DateString; status: DayStatus }[] {
  const map = toDayMap(records, today)
  const firstDay = [...map.keys()].sort()[0] ?? null
  const mm = String(month).padStart(2, '0')
  const result: { day: DateString; status: DayStatus }[] = []
  for (let d = 1; d <= daysInMonth(year, month); d++) {
    const day = `${year}-${mm}-${String(d).padStart(2, '0')}`
    result.push({ day, status: dayStatus(day, today, map, firstDay, isPlanDay) })
  }
  return result
}

/** One streak freeze per calendar month, and never on a day that already has study activity. */
export function canUseFreeze(
  records: StreakRecord[],
  day: DateString,
): { allowed: true } | { allowed: false; reason: string } {
  if (records.some((r) => r.day === day && isStudy(r.activity))) {
    return { allowed: false, reason: 'You already studied that day.' }
  }
  const month = day.slice(0, 7)
  if (records.some((r) => r.activity === 'freeze' && r.day.slice(0, 7) === month)) {
    return { allowed: false, reason: 'You have already used this month’s streak freeze.' }
  }
  return { allowed: true }
}
