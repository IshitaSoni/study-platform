import { MAX_DAILY_MINUTES } from "./build-plan";
import { formatDuration } from "./format";
import { BUFFER_EVERY_N_DAYS, CAPACITY_FACTOR } from "./scheduler";

/**
 * Daily study time is stored and sent as whole minutes. The form shows it as hours and
 * minutes ("1 h 30 min"); these helpers convert both ways and word the limits that way.
 */

export const MIN_DAILY_MINUTES = 10;
export { MAX_DAILY_MINUTES };

/** "1 h 30 min a day" style text for a number of minutes. */
export function formatDailyTime(minutes: number): string {
  return formatDuration(minutes * 60);
}

export const DAILY_TIME_TOO_SHORT = `Choose at least ${formatDailyTime(MIN_DAILY_MINUTES)} a day.`;
export const DAILY_TIME_TOO_LONG = `Choose ${formatDailyTime(MAX_DAILY_MINUTES)} a day or less.`;
export const DAILY_TIME_MISSING = `Enter your study time a day, at least ${formatDailyTime(MIN_DAILY_MINUTES)}.`;

/** Hours and minutes for the two fields, as text. 90 becomes { hours: "1", minutes: "30" }. */
export function splitDailyTime(totalMinutes: number): { hours: string; minutes: string } {
  return { hours: String(Math.floor(totalMinutes / 60)), minutes: String(totalMinutes % 60) };
}

export type DailyTime = { ok: true; minutes: number } | { ok: false; message: string };

/** The two fields as whole minutes, or the message to show. An empty field counts as 0. */
export function dailyTimeFromParts(hours: string, minutes: string): DailyTime {
  const h = hours.trim() === "" ? 0 : /^\d{1,2}$/.test(hours.trim()) ? Number(hours.trim()) : null;
  const m = minutes.trim() === "" ? 0 : /^\d{1,2}$/.test(minutes.trim()) ? Number(minutes.trim()) : null;
  if (h === null) return { ok: false, message: "Use a whole number of hours." };
  if (m === null || m > 59) return { ok: false, message: "Use a whole number of minutes from 0 to 59." };
  const total = h * 60 + m;
  if (total === 0) return { ok: false, message: DAILY_TIME_MISSING };
  if (total < MIN_DAILY_MINUTES) return { ok: false, message: DAILY_TIME_TOO_SHORT };
  if (total > MAX_DAILY_MINUTES) return { ok: false, message: DAILY_TIME_TOO_LONG };
  return { ok: true, minutes: total };
}

/** How the days are counted, in plain words, from the scheduler's own settings. */
export const DAYS_EXPLAINED =
  `Days include a ${Math.round((1 - CAPACITY_FACTOR) * 100)}% buffer each day for pausing and notes, ` +
  `and a catch-up day every ${BUFFER_EVERY_N_DAYS}th day. A video longer than a day's study time is split across days.`;
