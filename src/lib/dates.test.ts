import { describe, expect, it } from 'vitest'
import { addDays, daysInMonth, diffDays, startOfWeek, toLocalDate } from './dates'

describe('dates', () => {
  it('adds and subtracts days across month and year boundaries', () => {
    expect(addDays('2026-11-28', 3)).toBe('2026-12-01')
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
  })

  it('counts whole days between dates', () => {
    expect(diffDays('2026-11-01', '2026-11-29')).toBe(28)
    expect(diffDays('2026-11-29', '2026-11-01')).toBe(-28)
    expect(diffDays('2026-05-05', '2026-05-05')).toBe(0)
  })

  it('rejects invalid date strings', () => {
    expect(() => addDays('2026-13-01', 1)).toThrow('Invalid date string')
    expect(() => addDays('tomorrow', 1)).toThrow('Invalid date string')
  })

  it('finds the calendar date in a timezone, not in UTC', () => {
    // 20:00 UTC on 28 Nov is already 29 Nov in India (UTC+5:30)
    expect(toLocalDate('2026-11-28T20:00:00Z', 'Asia/Kolkata')).toBe('2026-11-29')
    expect(toLocalDate('2026-11-28T20:00:00Z', 'UTC')).toBe('2026-11-28')
    // 02:00 UTC on 29 Nov is still 28 Nov in New York
    expect(toLocalDate('2026-11-29T02:00:00Z', 'America/New_York')).toBe('2026-11-28')
  })

  it('finds the Monday of a week', () => {
    expect(startOfWeek('2026-11-29')).toBe('2026-11-23') // Sunday -> previous Monday
    expect(startOfWeek('2026-11-23')).toBe('2026-11-23') // Monday stays
    expect(startOfWeek('2026-11-25')).toBe('2026-11-23') // Wednesday
  })

  it('knows month lengths', () => {
    expect(daysInMonth(2026, 2)).toBe(28)
    expect(daysInMonth(2028, 2)).toBe(29)
    expect(daysInMonth(2026, 11)).toBe(30)
  })
})
