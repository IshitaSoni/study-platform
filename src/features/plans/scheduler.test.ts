import { describe, expect, it } from 'vitest'
import {
  buildSchedule,
  capacitySeconds,
  rebalanceSchedule,
  daysNeededFor,
  dailyMinutesToFit,
  type ScheduleInput,
  type ScheduleSection,
  type ScheduleVideo,
} from './scheduler'

const MIN = 60

function makeVideos(count: number, minutes: number): ScheduleVideo[] {
  return Array.from({ length: count }, (_, i) => ({ id: `v${i + 1}`, durationSec: minutes * MIN }))
}

function oneSection(videos: ScheduleVideo[]): ScheduleSection[] {
  return [{ key: 's1', name: 'All', videoIds: videos.map((v) => v.id) }]
}

function input(videos: ScheduleVideo[], overrides: Partial<ScheduleInput> = {}): ScheduleInput {
  return {
    videos,
    sections: oneSection(videos),
    startDate: '2026-12-01',
    durationDays: 30,
    dailyMinutes: 60,
    ...overrides,
  }
}

describe('capacity', () => {
  it('is 80% of the daily minutes', () => {
    expect(capacitySeconds(60)).toBe(2880)
    expect(capacitySeconds(90)).toBe(4320)
  })

})

describe('daysNeededFor: the one count of days', () => {
  it('matches buildSchedule, catch-up days included', () => {
    const videos = makeVideos(40, 25)
    const schedule = buildSchedule({ ...input(videos), durationDays: 365 })
    expect(daysNeededFor(videos.map((v) => v.durationSec), 60)).toBe(schedule.daysNeeded)
  })

  it('gives each part of a long video its own day, so it needs more than total / capacity', () => {
    // Ten 70-minute videos at 1 h a day (48 min usable): each becomes 48 + 22 min on two days.
    const lengths = Array.from({ length: 10 }, () => 70 * 60)
    // Packed end to end, 700 min / 48 = 15 study days; split per video, 20 study days
    // plus catch-up days 7, 14 and 21 = 23 days.
    expect(daysNeededFor(lengths, 60)).toBe(23)
  })

  it('applies the 20% buffer once', () => {
    // One 48-minute video at 1 h a day: exactly one day (not 48 / 0.64 = 75 min).
    expect(daysNeededFor([48 * 60], 60)).toBe(1)
    expect(daysNeededFor([48 * 60 + 1], 60)).toBe(2)
  })

  it('finds the daily time that fits, checked with the same count', () => {
    const lengths = Array.from({ length: 30 }, (_, i) => (20 + (i % 7) * 9) * 60)
    const minutes = dailyMinutesToFit(lengths, 10, 30)
    expect(minutes).not.toBeNull()
    expect(daysNeededFor(lengths, minutes!)).toBeLessThanOrEqual(10)
    expect(daysNeededFor(lengths, minutes! - 1)).toBeGreaterThan(10)
  })

  it('is 0 for no videos', () => {
    expect(daysNeededFor([], 60)).toBe(0)
  })
})

describe('buildSchedule: packing', () => {
  it('fits as many whole videos as capacity allows, in order', () => {
    // capacity 48 min: two 20 min videos fit (40), a third would make 60
    const result = buildSchedule(input(makeVideos(6, 20)))
    expect(result.days).toHaveLength(3)
    expect(result.days[0].items.map((i) => i.videoId)).toEqual(['v1', 'v2'])
    expect(result.days[2].items.map((i) => i.videoId)).toEqual(['v5', 'v6'])
    expect(result.fits).toBe(true)
    expect(result.shortfall).toBe(null)
  })

  it('never plans more than a day of capacity unless a video is longer than one day', () => {
    const videos = [7, 33, 12, 41, 9, 25, 18, 30, 5, 44, 15, 22].map((m, i) => ({
      id: `v${i + 1}`,
      durationSec: m * MIN,
    }))
    const result = buildSchedule(input(videos, { dailyMinutes: 75, durationDays: 60 }))
    for (const day of result.days) {
      expect(day.plannedSeconds).toBeLessThanOrEqual(capacitySeconds(75))
    }
  })

  it('schedules every second of video exactly once', () => {
    const videos = makeVideos(15, 17)
    const result = buildSchedule(input(videos, { durationDays: 40 }))
    const planned = result.days.reduce((sum, d) => sum + d.plannedSeconds, 0)
    expect(planned).toBe(result.totalSeconds)
    const ids = result.days.flatMap((d) => d.items.map((i) => i.videoId))
    expect(ids).toEqual(videos.map((v) => v.id))
  })

  it('assigns consecutive calendar dates starting at the start date', () => {
    const result = buildSchedule(input(makeVideos(6, 20), { startDate: '2026-12-30' }))
    expect(result.days.map((d) => d.date)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01'])
    expect(result.days.map((d) => d.dayNumber)).toEqual([1, 2, 3])
  })

  it('is deterministic', () => {
    const a = buildSchedule(input(makeVideos(20, 25)))
    const b = buildSchedule(input(makeVideos(20, 25)))
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
  })
})

describe('buildSchedule: buffer days', () => {
  it('makes every 7th day a buffer day with no videos', () => {
    // 40 min videos at 60 min/day: one per day
    const result = buildSchedule(input(makeVideos(20, 40), { durationDays: 40 }))
    const buffers = result.days.filter((d) => d.kind === 'buffer')
    expect(buffers.map((d) => d.dayNumber)).toEqual([7, 14, 21])
    for (const buffer of buffers) expect(buffer.items).toHaveLength(0)
    expect(result.days).toHaveLength(23)
  })

  it('does not add a buffer day after the last study day', () => {
    const result = buildSchedule(input(makeVideos(6, 40)))
    expect(result.days).toHaveLength(6)
    expect(result.days.every((d) => d.kind === 'study')).toBe(true)
  })
})

describe('buildSchedule: long videos', () => {
  it('splits a video longer than one day into consecutive parts', () => {
    // 2 hours = 7200 s, capacity 2880 s -> parts of 2880, 2880, 1440
    const videos = [{ id: 'long', durationSec: 7200 }]
    const result = buildSchedule(input(videos, { durationDays: 10 }))
    expect(result.days).toHaveLength(3)
    expect(result.days.map((d) => d.items[0].seconds)).toEqual([2880, 2880, 1440])
    expect(result.days.map((d) => d.items[0].part)).toEqual([1, 2, 3])
    expect(result.days.map((d) => d.items[0].parts)).toEqual([3, 3, 3])
  })

  it('lets a short video share the last day of a split video', () => {
    const videos = [
      { id: 'long', durationSec: 3600 }, // parts: 2880 + 720
      { id: 'short', durationSec: 600 },
    ]
    const result = buildSchedule(input(videos, { durationDays: 10 }))
    expect(result.days).toHaveLength(2)
    expect(result.days[1].items.map((i) => i.videoId)).toEqual(['long', 'short'])
  })
})

describe('buildSchedule: quiz slots', () => {
  it('puts each section quiz on the day its last video is scheduled', () => {
    const videos = makeVideos(6, 40) // one video per day
    const sections: ScheduleSection[] = [
      { key: 'basics', name: 'Basics', videoIds: ['v1', 'v2', 'v3'] },
      { key: 'models', name: 'Models', videoIds: ['v4', 'v5', 'v6'] },
    ]
    const result = buildSchedule(input(videos, { sections, durationDays: 20 }))
    expect(result.days[2].quizSectionKeys).toEqual(['basics'])
    expect(result.days[5].quizSectionKeys).toEqual(['models'])
    expect(result.days[0].quizSectionKeys).toEqual([])
  })

  it('can put two quizzes on one day when two short sections end together', () => {
    const videos = makeVideos(2, 10)
    const sections: ScheduleSection[] = [
      { key: 'a', name: 'A', videoIds: ['v1'] },
      { key: 'b', name: 'B', videoIds: ['v2'] },
    ]
    const result = buildSchedule(input(videos, { sections }))
    expect(result.days).toHaveLength(1)
    expect(result.days[0].quizSectionKeys).toEqual(['a', 'b'])
  })
})

describe('buildSchedule: when it does not fit', () => {
  it('returns the full schedule with a shortfall instead of dropping videos', () => {
    // ten 40 min videos at 60 min/day take one study day each, plus the day-7 buffer = 11 days; only 5 are available
    const result = buildSchedule(input(makeVideos(10, 40), { durationDays: 5 }))
    expect(result.fits).toBe(false)
    expect(result.daysNeeded).toBe(11)
    expect(result.days.flatMap((d) => d.items)).toHaveLength(10)
    expect(result.shortfall?.extraDaysNeeded).toBe(6)
  })

  it('finds the smallest daily time that would make it fit', () => {
    // two 40 min videos a day need 80 min of capacity -> 100 min/day (100 * 0.8 = 80)
    const result = buildSchedule(input(makeVideos(10, 40), { durationDays: 5 }))
    expect(result.shortfall?.requiredDailyMinutes).toBe(100)
    const retry = buildSchedule(input(makeVideos(10, 40), { durationDays: 5, dailyMinutes: 100 }))
    expect(retry.fits).toBe(true)
  })

  it('reports null when no daily time up to 24 hours would help', () => {
    // 100 hours of video cannot be covered in one day even studying 24 hours (capacity is 80% of that)
    const videos = makeVideos(100, 60)
    const result = buildSchedule(input(videos, { durationDays: 1, dailyMinutes: 60 }))
    expect(result.fits).toBe(false)
    expect(result.shortfall?.requiredDailyMinutes).toBe(null)
  })
})

describe('buildSchedule: input checks', () => {
  const videos = makeVideos(3, 10)

  it('rejects sections that miss a video', () => {
    const sections = [{ key: 's', name: 'S', videoIds: ['v1', 'v2'] }]
    expect(() => buildSchedule(input(videos, { sections }))).toThrow('every video exactly once')
  })

  it('rejects sections that reorder videos', () => {
    const sections = [{ key: 's', name: 'S', videoIds: ['v2', 'v1', 'v3'] }]
    expect(() => buildSchedule(input(videos, { sections }))).toThrow('playlist order')
  })

  it('rejects empty sections, bad durations and empty playlists', () => {
    const sections = [
      { key: 'a', name: 'A', videoIds: ['v1', 'v2', 'v3'] },
      { key: 'b', name: 'B', videoIds: [] },
    ]
    expect(() => buildSchedule(input(videos, { sections }))).toThrow('at least one video')
    expect(() => buildSchedule(input(videos, { durationDays: 0 }))).toThrow('durationDays')
    expect(() => buildSchedule(input(videos, { dailyMinutes: 0 }))).toThrow('dailyMinutes')
    expect(() => buildSchedule(input([], { sections: [] }))).toThrow('at least one video')
    const bad = [{ id: 'x', durationSec: 0 }]
    expect(() => buildSchedule(input(bad))).toThrow('positive duration')
  })
})

describe('rebalanceSchedule', () => {
  // 12 videos of 40 min, 1 per day: day 7 is a buffer, so the plan needs 13 days
  const videos = makeVideos(12, 40)

  it('re-spreads unfinished videos from today and keeps buffer days aligned', () => {
    const original = input(videos, { durationDays: 20 })
    // Four days in, the student only finished v1 and v2
    const result = rebalanceSchedule(original, ['v1', 'v2'], '2026-12-05')
    expect(result.days[0].date).toBe('2026-12-05')
    expect(result.days[0].dayNumber).toBe(5)
    const scheduled = result.days.flatMap((d) => d.items.map((i) => i.videoId))
    expect(scheduled).toEqual(['v3', 'v4', 'v5', 'v6', 'v7', 'v8', 'v9', 'v10', 'v11', 'v12'])
    // day 7 (two days after day 5) is still a buffer day
    expect(result.days.find((d) => d.dayNumber === 7)?.kind).toBe('buffer')
    expect(result.daysAvailable).toBe(16)
    expect(result.fits).toBe(true)
  })

  it('reports a shortfall when too little time is left', () => {
    const result = rebalanceSchedule(input(videos, { durationDays: 14 }), ['v1', 'v2'], '2026-12-05')
    expect(result.daysAvailable).toBe(10)
    expect(result.fits).toBe(false)
    expect(result.shortfall?.extraDaysNeeded).toBe(2)
    expect(result.shortfall?.requiredDailyMinutes).toBe(100)
  })

  it('drops finished sections and keeps section keys for the rest', () => {
    const sections: ScheduleSection[] = [
      { key: 'a', name: 'A', videoIds: ['v1', 'v2', 'v3', 'v4'] },
      { key: 'b', name: 'B', videoIds: videos.slice(4).map((v) => v.id) },
    ]
    const result = rebalanceSchedule(input(videos, { sections, durationDays: 20 }), ['v1', 'v2', 'v3', 'v4'], '2026-12-06')
    const keys = result.days.flatMap((d) => d.quizSectionKeys)
    expect(keys).toEqual(['b'])
  })

  it('starts at the original start date if today is before it', () => {
    const result = rebalanceSchedule(input(videos, { durationDays: 20 }), [], '2026-11-20')
    expect(result.days[0].date).toBe('2026-12-01')
    expect(result.days[0].dayNumber).toBe(1)
  })

  it('returns an empty, fitting schedule when everything is done', () => {
    const ids = videos.map((v) => v.id)
    const result = rebalanceSchedule(input(videos), ids, '2026-12-10')
    expect(result.days).toHaveLength(0)
    expect(result.fits).toBe(true)
    expect(result.daysNeeded).toBe(0)
  })

  it('has no days left once the plan end date has passed', () => {
    const result = rebalanceSchedule(input(videos, { durationDays: 10 }), ['v1'], '2027-01-30')
    expect(result.daysAvailable).toBe(0)
    expect(result.fits).toBe(false)
  })
})
