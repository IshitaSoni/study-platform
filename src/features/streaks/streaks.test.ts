import { describe, expect, it } from 'vitest'
import { canUseFreeze, computeStreaks, monthStatuses, type StreakRecord } from './streaks'

const v = (day: string): StreakRecord => ({ day, activity: 'video' })
const q = (day: string): StreakRecord => ({ day, activity: 'quiz' })
const rest = (day: string): StreakRecord => ({ day, activity: 'rest' })
const freeze = (day: string): StreakRecord => ({ day, activity: 'freeze' })

describe('computeStreaks', () => {
  it('is all zeros with no records', () => {
    expect(computeStreaks([], '2026-11-29')).toEqual({
      current: 0,
      longest: 0,
      studiedToday: false,
      totalStudyDays: 0,
    })
  })

  it('counts consecutive study days ending today', () => {
    const records = [v('2026-11-27'), q('2026-11-28'), v('2026-11-29')]
    const result = computeStreaks(records, '2026-11-29')
    expect(result.current).toBe(3)
    expect(result.longest).toBe(3)
    expect(result.studiedToday).toBe(true)
  })

  it('keeps the streak alive until the end of today if yesterday was studied', () => {
    const records = [v('2026-11-27'), v('2026-11-28')]
    const result = computeStreaks(records, '2026-11-29')
    expect(result.current).toBe(2)
    expect(result.studiedToday).toBe(false)
  })

  it('resets the current streak after a missed day but remembers the longest', () => {
    const records = [v('2026-11-20'), v('2026-11-21'), v('2026-11-22'), v('2026-11-23'), v('2026-11-28')]
    const result = computeStreaks(records, '2026-11-29')
    expect(result.current).toBe(1)
    expect(result.longest).toBe(4)
  })

  it('is zero when the last study day was two or more days ago', () => {
    const result = computeStreaks([v('2026-11-26')], '2026-11-29')
    expect(result.current).toBe(0)
    expect(result.longest).toBe(1)
  })

  it('rest and freeze days bridge a gap without adding to the streak', () => {
    const records = [v('2026-11-25'), rest('2026-11-26'), freeze('2026-11-27'), v('2026-11-28'), v('2026-11-29')]
    const result = computeStreaks(records, '2026-11-29')
    expect(result.current).toBe(3)
    expect(result.longest).toBe(3)
    expect(result.totalStudyDays).toBe(3)
  })

  it('a rest day today keeps yesterday’s streak', () => {
    const records = [v('2026-11-27'), v('2026-11-28'), rest('2026-11-29')]
    const result = computeStreaks(records, '2026-11-29')
    expect(result.current).toBe(2)
    expect(result.studiedToday).toBe(false)
  })

  it('study beats rest when both exist for a day', () => {
    const result = computeStreaks([rest('2026-11-29'), v('2026-11-29')], '2026-11-29')
    expect(result.current).toBe(1)
    expect(result.studiedToday).toBe(true)
  })

  it('ignores records from the future', () => {
    const result = computeStreaks([v('2026-11-29'), v('2026-11-30'), v('2026-12-01')], '2026-11-29')
    expect(result.current).toBe(1)
    expect(result.totalStudyDays).toBe(1)
  })
})

describe('monthStatuses', () => {
  it('labels each day of the month for the calendar', () => {
    const records = [v('2026-11-23'), rest('2026-11-24'), freeze('2026-11-25'), v('2026-11-27')]
    const days = monthStatuses(records, 2026, 11, '2026-11-29')
    const status = (d: string) => days.find((x) => x.day === d)?.status
    expect(days).toHaveLength(30)
    expect(status('2026-11-10')).toBe('empty') // before the first activity
    expect(status('2026-11-23')).toBe('studied')
    expect(status('2026-11-24')).toBe('rest')
    expect(status('2026-11-25')).toBe('freeze')
    expect(status('2026-11-26')).toBe('missed')
    expect(status('2026-11-28')).toBe('missed')
    expect(status('2026-11-29')).toBe('today')
    expect(status('2026-11-30')).toBe('future')
  })
})

describe('canUseFreeze', () => {
  it('allows one freeze per calendar month', () => {
    expect(canUseFreeze([], '2026-11-26').allowed).toBe(true)
    const used = canUseFreeze([freeze('2026-11-03')], '2026-11-26')
    expect(used.allowed).toBe(false)
    expect(canUseFreeze([freeze('2026-10-30')], '2026-11-26').allowed).toBe(true)
  })

  it('does not allow a freeze on a day already studied', () => {
    expect(canUseFreeze([v('2026-11-26')], '2026-11-26').allowed).toBe(false)
  })
})

describe('days with no active plan (paused or finished)', () => {
  // A plan active on the 20th-22nd, paused on the 23rd, resumed on the 27th.
  const isPlanDay = (day: string) => (day >= '2026-11-20' && day <= '2026-11-22') || day >= '2026-11-27'

  it('are never missed in the calendar', () => {
    const records = [v('2026-11-21'), v('2026-11-27')]
    const days = monthStatuses(records, 2026, 11, '2026-11-29', isPlanDay)
    const status = (d: string) => days.find((x) => x.day === d)?.status
    expect(status('2026-11-22')).toBe('missed')
    expect(status('2026-11-24')).toBe('off')
    expect(status('2026-11-28')).toBe('missed')
  })

  it('keep the streak alive across a pause without adding to it', () => {
    const records = [v('2026-11-20'), v('2026-11-21'), v('2026-11-22'), v('2026-11-27'), v('2026-11-28')]
    expect(computeStreaks(records, '2026-11-28')).toMatchObject({ current: 2, longest: 3 })
    expect(computeStreaks(records, '2026-11-28', isPlanDay)).toMatchObject({ current: 5, longest: 5 })
  })

  it('still break the streak on a missed plan day', () => {
    const records = [v('2026-11-20'), v('2026-11-21'), v('2026-11-28')]
    expect(computeStreaks(records, '2026-11-28', isPlanDay)).toMatchObject({ current: 1, longest: 2 })
  })

  it('bridge back to today after a finished plan', () => {
    const finished = (day: string) => day <= '2026-11-22'
    const records = [v('2026-11-21'), v('2026-11-22')]
    expect(computeStreaks(records, '2026-11-29', finished).current).toBe(2)
  })
})
