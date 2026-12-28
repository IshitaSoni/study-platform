import { addDays, diffDays, type DateString } from '../../lib/dates'

/**
 * Deterministic study scheduler. Pure functions only: no I/O, no LLM, no clock.
 *
 * Rules (see CLAUDE.md):
 * - Daily capacity = daily minutes x 0.8 (`CAPACITY_FACTOR`), applied once, here only. The 20%
 *   buffer covers pausing, note-taking and quizzes.
 * - Videos keep playlist order. A video is never split across days unless it is longer than one
 *   day's capacity, in which case it is split into consecutive parts on fresh days.
 * - Every 7th day (day 7, 14, ...) is a buffer/revision day with no new videos. A buffer day is
 *   never added after the last study day.
 * - A quiz slot is attached to the day on which the last video of a section is scheduled.
 * - If the plan does not fit the time available, the schedule is still returned in full with
 *   `fits: false` and a shortfall, so the UI can offer choices. Nothing is silently dropped.
 */

export const CAPACITY_FACTOR = 0.8
export const BUFFER_EVERY_N_DAYS = 7
const MAX_DAILY_MINUTES_SEARCH = 24 * 60

export interface ScheduleVideo {
  id: string
  durationSec: number
}

export interface ScheduleSection {
  /** Stable identifier (for example the section id); quiz slots refer to it. */
  key: string
  name: string
  videoIds: string[]
}

export interface ScheduleInput {
  /** All videos, in playlist order. */
  videos: ScheduleVideo[]
  /** Sections must list every video exactly once, in playlist order. */
  sections: ScheduleSection[]
  startDate: DateString
  durationDays: number
  dailyMinutes: number
  /** Day number of the first scheduled day (1 for a new plan). Keeps buffer days aligned on re-balance. */
  firstDayNumber?: number
}

export interface DayItem {
  videoId: string
  seconds: number
  /** 1-based part number; parts > 1 only for videos longer than one day's capacity. */
  part: number
  parts: number
}

export interface DayPlan {
  dayNumber: number
  date: DateString
  kind: 'study' | 'buffer'
  items: DayItem[]
  /** Keys of sections whose quiz is due on this day. */
  quizSectionKeys: string[]
  plannedSeconds: number
}

export interface Shortfall {
  extraDaysNeeded: number
  /** Smallest daily study time (minutes) that would make the plan fit, or null if none up to 24h. */
  requiredDailyMinutes: number | null
}

export interface Schedule {
  days: DayPlan[]
  daysAvailable: number
  daysNeeded: number
  fits: boolean
  totalSeconds: number
  shortfall: Shortfall | null
}

export class ScheduleInputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ScheduleInputError'
  }
}

export function capacitySeconds(dailyMinutes: number): number {
  return Math.round(dailyMinutes * 60 * CAPACITY_FACTOR)
}


function isBufferDay(dayNumber: number): boolean {
  return dayNumber % BUFFER_EVERY_N_DAYS === 0
}

function validate(input: ScheduleInput): void {
  if (!Number.isInteger(input.durationDays) || input.durationDays < 1) {
    throw new ScheduleInputError('durationDays must be a whole number of at least 1')
  }
  if (!Number.isFinite(input.dailyMinutes) || capacitySeconds(input.dailyMinutes) < 1) {
    throw new ScheduleInputError('dailyMinutes must be a positive number')
  }
  const firstDay = input.firstDayNumber ?? 1
  if (!Number.isInteger(firstDay) || firstDay < 1) {
    throw new ScheduleInputError('firstDayNumber must be a whole number of at least 1')
  }
  if (input.videos.length === 0) {
    throw new ScheduleInputError('at least one video is required')
  }
  const seen = new Set<string>()
  for (const video of input.videos) {
    if (!Number.isFinite(video.durationSec) || video.durationSec <= 0) {
      throw new ScheduleInputError(`video ${video.id} must have a positive duration`)
    }
    if (seen.has(video.id)) {
      throw new ScheduleInputError(`video ${video.id} appears more than once`)
    }
    seen.add(video.id)
  }
  if (input.sections.some((section) => section.videoIds.length === 0)) {
    throw new ScheduleInputError('every section needs at least one video')
  }
  const flat = input.sections.flatMap((section) => section.videoIds)
  if (flat.length !== input.videos.length || flat.some((id, i) => id !== input.videos[i].id)) {
    throw new ScheduleInputError('sections must list every video exactly once, in playlist order')
  }
}

function placeVideos(input: ScheduleInput, capacity: number): DayPlan[] {
  const durations = new Map(input.videos.map((v) => [v.id, v.durationSec]))
  const days: DayPlan[] = []
  let dayNumber = input.firstDayNumber ?? 1

  const pushDay = (kind: DayPlan['kind']): DayPlan => {
    const day: DayPlan = {
      dayNumber,
      date: addDays(input.startDate, days.length),
      kind,
      items: [],
      quizSectionKeys: [],
      plannedSeconds: 0,
    }
    days.push(day)
    dayNumber += 1
    return day
  }

  // Buffer days are created lazily, only when a later study day needs them.
  const openStudyDay = (): DayPlan => {
    while (isBufferDay(dayNumber)) pushDay('buffer')
    return pushDay('study')
  }

  let current: DayPlan | null = null
  let used = 0

  for (const section of input.sections) {
    for (let i = 0; i < section.videoIds.length; i++) {
      const videoId = section.videoIds[i]
      const duration = durations.get(videoId) as number

      if (duration > capacity) {
        const parts = Math.ceil(duration / capacity)
        for (let part = 1; part <= parts; part++) {
          const day = openStudyDay()
          const seconds = part < parts ? capacity : duration - capacity * (parts - 1)
          day.items.push({ videoId, seconds, part, parts })
          day.plannedSeconds += seconds
          current = day
          used = seconds
        }
      } else {
        if (current === null || used + duration > capacity) {
          current = openStudyDay()
          used = 0
        }
        current.items.push({ videoId, seconds: duration, part: 1, parts: 1 })
        current.plannedSeconds += duration
        used += duration
      }

      if (i === section.videoIds.length - 1 && current !== null) {
        current.quizSectionKeys.push(section.key)
      }
    }
  }
  return days
}

/** Fewest whole minutes a day, above `input.dailyMinutes`, at which the videos fit in `durationDays`. */
function minutesToFit(input: ScheduleInput, durationDays: number): number | null {
  for (let minutes = Math.floor(input.dailyMinutes) + 1; minutes <= MAX_DAILY_MINUTES_SEARCH; minutes++) {
    if (placeVideos(input, capacitySeconds(minutes)).length <= durationDays) return minutes
  }
  return null
}

/** Videos as lengths only, in playlist order. Where they fall on days does not depend on sections. */
function lengthsInput(videoSeconds: readonly number[], dailyMinutes: number): ScheduleInput {
  const videos = videoSeconds.filter((s) => s > 0).map((durationSec, i) => ({ id: `v${i}`, durationSec }))
  return {
    videos,
    sections: [{ key: 'all', name: 'All', videoIds: videos.map((v) => v.id) }],
    startDate: '2000-01-01',
    durationDays: 1,
    dailyMinutes,
  }
}

/**
 * THE number of days a list of videos needs at `dailyMinutes` a day: the 20% buffer, a
 * catch-up day every 7th day, long videos split across days, whole videos otherwise. It is
 * the same count the scheduler gives a plan, so the live estimate, the suggested duration,
 * "fits your time" and the quick fixes all agree. Lengths in seconds, in playlist order.
 */
export function daysNeededFor(videoSeconds: readonly number[], dailyMinutes: number): number {
  const input = lengthsInput(videoSeconds, dailyMinutes)
  if (input.videos.length === 0) return 0
  return placeVideos(input, capacitySeconds(dailyMinutes)).length
}

/** Fewest whole minutes a day, above `dailyMinutes`, that fit the videos in `durationDays`; null if none up to 24 h. */
export function dailyMinutesToFit(videoSeconds: readonly number[], durationDays: number, dailyMinutes: number): number | null {
  const input = lengthsInput(videoSeconds, dailyMinutes)
  if (input.videos.length === 0) return null
  return minutesToFit(input, durationDays)
}

function scheduleFor(input: ScheduleInput): Schedule {
  const days = placeVideos(input, capacitySeconds(input.dailyMinutes))
  const totalSeconds = input.videos.reduce((sum, v) => sum + v.durationSec, 0)
  const fits = days.length <= input.durationDays

  let shortfall: Shortfall | null = null
  if (!fits) {
    shortfall = { extraDaysNeeded: days.length - input.durationDays, requiredDailyMinutes: minutesToFit(input, input.durationDays) }
  }

  return { days, daysAvailable: input.durationDays, daysNeeded: days.length, fits, totalSeconds, shortfall }
}

/** Build a day-by-day schedule for a new plan. */
export function buildSchedule(input: ScheduleInput): Schedule {
  validate(input)
  return scheduleFor(input)
}

/**
 * Re-spread the videos that are not yet completed over the days that remain, starting today.
 * `input` is the original plan input. Section keys are preserved; fully completed sections drop out.
 */
export function rebalanceSchedule(
  input: ScheduleInput,
  completedVideoIds: Iterable<string>,
  today: DateString,
): Schedule {
  validate(input)
  const done = new Set(completedVideoIds)
  const videos = input.videos.filter((v) => !done.has(v.id))
  const sections = input.sections
    .map((section) => ({ ...section, videoIds: section.videoIds.filter((id) => !done.has(id)) }))
    .filter((section) => section.videoIds.length > 0)

  const elapsed = Math.min(Math.max(diffDays(input.startDate, today), 0), input.durationDays)
  const remainingDays = input.durationDays - elapsed

  if (videos.length === 0) {
    return { days: [], daysAvailable: remainingDays, daysNeeded: 0, fits: true, totalSeconds: 0, shortfall: null }
  }

  return scheduleFor({
    ...input,
    videos,
    sections,
    startDate: elapsed > 0 ? today : input.startDate,
    durationDays: remainingDays,
    firstDayNumber: (input.firstDayNumber ?? 1) + elapsed,
  })
}
