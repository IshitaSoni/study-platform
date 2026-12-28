import { MAX_DAILY_MINUTES, MAX_DURATION_DAYS } from "./build-plan";
import { formatDailyTime } from "./daily-time";
import { formatDuration } from "./format";
import { daysNeededFor } from "./scheduler";

/**
 * The pasted-playlist card's live line and suggested duration, worked out in the browser as
 * the student types: no AI and no server call. The days come from `daysNeededFor`, the same
 * count the server's planner uses, so what is suggested here fits when the plan is built.
 */

export const LINK_DEFAULT_MINUTES = 60;
/** When an hour a day would take more than a year, the suggestion goes up in these steps. */
const DEFAULT_MINUTES_STEP = 15;

/** Days the videos need at `dailyMinutes` a day, or null past the longest plan (365 days). */
export function daysNeeded(videoSeconds: readonly number[], dailyMinutes: number): number | null {
  const days = Math.max(1, daysNeededFor(videoSeconds, dailyMinutes));
  return days <= MAX_DURATION_DAYS ? days : null;
}

/**
 * Starting values for a pasted playlist: an hour a day and exactly the days that needs, so the
 * suggestion always fits. If that is more than a year, the time a day goes up in 15-minute
 * steps until it fits (up to 10 h); `fits` is false only when even that is not enough.
 */
export function linkPlanDefaults(videoSeconds: readonly number[]): { durationDays: string; dailyMinutes: number; fits: boolean } {
  for (let minutes = LINK_DEFAULT_MINUTES; minutes <= MAX_DAILY_MINUTES; minutes += DEFAULT_MINUTES_STEP) {
    const days = daysNeeded(videoSeconds, minutes);
    if (days !== null) return { durationDays: String(days), dailyMinutes: minutes, fits: true };
  }
  return { durationDays: String(MAX_DURATION_DAYS), dailyMinutes: MAX_DAILY_MINUTES, fits: false };
}

function wholeNumber(value: string): number | null {
  return /^\d{1,4}$/.test(value.trim()) ? Number(value.trim()) : null;
}

export interface LinkEstimate {
  /** "128 videos, 20 h 47 min: at 1 h 30 min a day that is N days." Null until the time is valid. */
  line: string | null;
  /** Shown when the chosen days cannot hold the playlist, or the days are out of range. */
  warning: string | null;
  /** The days are in range, so "Show my plan" may be pressed. */
  valid: boolean;
}

export function linkEstimate(input: {
  videoCount: number;
  totalSec: number;
  /** Each video's length in seconds, in playlist order. */
  videoSeconds: readonly number[];
  durationDays: string;
  /** Whole minutes from the time fields, or null while they are not valid (they show their own message). */
  dailyMinutes: number | null;
}): LinkEstimate {
  const days = wholeNumber(input.durationDays);
  const minutes = input.dailyMinutes;
  const videos = `${input.videoCount} ${input.videoCount === 1 ? "video" : "videos"}, ${formatDuration(input.totalSec)}`;

  if (minutes === null) return { line: null, warning: null, valid: false };
  const time = formatDailyTime(minutes);
  const needed = daysNeeded(input.videoSeconds, minutes);
  const line =
    needed === null
      ? `${videos}: at ${time} a day that is more than ${MAX_DURATION_DAYS} days.`
      : `${videos}: at ${time} a day that is ${needed} ${needed === 1 ? "day" : "days"}.`;

  if (days === null || days < 1 || days > MAX_DURATION_DAYS) {
    return { line, warning: `Choose between 1 and ${MAX_DURATION_DAYS} days.`, valid: false };
  }
  if (needed === null) {
    return {
      line,
      warning: `Even ${MAX_DURATION_DAYS} days is not enough at ${time} a day. Add more time a day, or leave out some sections in the next step.`,
      valid: true,
    };
  }
  if (days < needed) {
    return {
      line,
      warning: `${days} ${days === 1 ? "day is" : "days are"} not enough. Choose ${needed} days or more time a day, or leave out some sections in the next step.`,
      valid: true,
    };
  }
  return { line, warning: null, valid: true };
}
