import { addDays } from "@/lib/dates";
import { MAX_DAILY_MINUTES, MAX_DURATION_DAYS } from "./build-plan";
import { MIN_DAILY_MINUTES, dailyTimeFromParts, formatDailyTime } from "./daily-time";
import { formatShortDate } from "./format";
import { BUFFER_EVERY_N_DAYS, CAPACITY_FACTOR, daysNeededFor } from "./scheduler";

/**
 * The pace editor on the plan preview: days and time a day, each worked out from the other in
 * the browser with `daysNeededFor` (the planner's own count). No server or AI call.
 */

/** Suggested times a day are whole multiples of this. */
export const PACE_STEP_MINUTES = 5;

export type PaceResult<T> = { ok: true; value: T } | { ok: false; message: string };

/** Days the videos need at `minutes` a day. Refuses when that is more than the longest plan. */
export function daysForTime(videoSeconds: readonly number[], minutes: number): PaceResult<number> {
  const days = Math.max(1, daysNeededFor(videoSeconds, minutes));
  if (days > MAX_DURATION_DAYS) {
    return {
      ok: false,
      message: `At ${formatDailyTime(minutes)} a day this plan takes more than ${MAX_DURATION_DAYS} days. Add more time a day.`,
    };
  }
  return { ok: true, value: days };
}

/**
 * The least time a day, in steps of 5 minutes, at which the videos fit in `days`. Each step
 * is checked with the planner's count, so the answer always fits.
 */
export function timeForDays(videoSeconds: readonly number[], days: number): PaceResult<number> {
  if (!Number.isInteger(days) || days < 1 || days > MAX_DURATION_DAYS) {
    return { ok: false, message: `Choose between 1 and ${MAX_DURATION_DAYS} days.` };
  }
  const first = Math.ceil(MIN_DAILY_MINUTES / PACE_STEP_MINUTES) * PACE_STEP_MINUTES;
  for (let minutes = first; minutes <= MAX_DAILY_MINUTES; minutes += PACE_STEP_MINUTES) {
    if (daysNeededFor(videoSeconds, minutes) <= days) return { ok: true, value: minutes };
  }
  return {
    ok: false,
    message: `Even ${formatDailyTime(MAX_DAILY_MINUTES)} a day is not enough for ${days} ${days === 1 ? "day" : "days"}. Choose more days.`,
  };
}

/** Days typed into the field: a whole number from 1 to 365, or the message to show. */
export function parseDays(value: string): PaceResult<number> {
  const trimmed = value.trim();
  if (!/^\d{1,4}$/.test(trimmed)) return { ok: false, message: `Enter a whole number of days, from 1 to ${MAX_DURATION_DAYS}.` };
  const days = Number(trimmed);
  if (days < 1 || days > MAX_DURATION_DAYS) return { ok: false, message: `Choose between 1 and ${MAX_DURATION_DAYS} days.` };
  return { ok: true, value: days };
}

/**
 * "At 2 h 15 min a day this plan takes 44 days, finishing on Sat 9 Feb, including a catch-up
 * day every 7th day and a 20% buffer."
 */
export function paceLine(videoSeconds: readonly number[], minutes: number, startDate: string): string {
  const days = Math.max(1, daysNeededFor(videoSeconds, minutes));
  const finish = formatShortDate(addDays(startDate, days - 1));
  return (
    `At ${formatDailyTime(minutes)} a day this plan takes ${days} ${days === 1 ? "day" : "days"}, finishing on ${finish}, ` +
    `including a catch-up day every ${BUFFER_EVERY_N_DAYS}th day and a ${Math.round((1 - CAPACITY_FACTOR) * 100)}% buffer.`
  );
}

export interface Pace {
  durationDays: number;
  dailyMinutes: number;
}

/** The student typed days: they stay as typed, and the time a day follows. */
export function paceFromDays(videoSeconds: readonly number[], daysText: string): PaceResult<Pace> {
  const days = parseDays(daysText);
  if (!days.ok) return days;
  const minutes = timeForDays(videoSeconds, days.value);
  if (!minutes.ok) return minutes;
  return { ok: true, value: { durationDays: days.value, dailyMinutes: minutes.value } };
}

/** The student typed a time a day: it stays as typed, and the days follow. */
export function paceFromTime(videoSeconds: readonly number[], hours: string, minutes: string): PaceResult<Pace> {
  const time = dailyTimeFromParts(hours, minutes);
  if (!time.ok) return time;
  const days = daysForTime(videoSeconds, time.minutes);
  if (!days.ok) return days;
  return { ok: true, value: { durationDays: days.value, dailyMinutes: time.minutes } };
}

/** Whether `pace` holds the videos: the planner's own count. */
export function paceFits(videoSeconds: readonly number[], pace: Pace): boolean {
  return Math.max(1, daysNeededFor(videoSeconds, pace.dailyMinutes)) <= pace.durationDays;
}

export interface PaceCards {
  /** The student's own numbers already fit: no cards. */
  fits: boolean;
  /** Same days, time a day raised to what fits. Null when even 10 h a day is not enough. */
  keepDays: Pace | null;
  /** Same time a day, days raised to what fits. Null when it would take more than a year. */
  keepTime: Pace | null;
}

/** The two choices offered when the student's own numbers do not fit. */
export function paceCards(videoSeconds: readonly number[], original: Pace): PaceCards {
  if (paceFits(videoSeconds, original)) return { fits: true, keepDays: null, keepTime: null };
  const time = timeForDays(videoSeconds, original.durationDays);
  const days = daysForTime(videoSeconds, original.dailyMinutes);
  return {
    fits: false,
    keepDays: time.ok ? { durationDays: original.durationDays, dailyMinutes: time.value } : null,
    keepTime: days.ok ? { durationDays: days.value, dailyMinutes: original.dailyMinutes } : null,
  };
}
