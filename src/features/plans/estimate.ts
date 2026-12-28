import { MAX_DURATION_DAYS } from "./build-plan";
import { formatDailyTime } from "./daily-time";
import { formatDuration } from "./format";
import { studyBudgetSeconds } from "./scheduler";

/**
 * Plain arithmetic for the pasted-playlist card, run in the browser as the student types:
 * no AI and no server call. Uses the scheduler's own rules (80% of the daily time, every 7th
 * day for review), so it agrees with the preview; the preview, which packs whole videos into
 * days, has the final word.
 */

export const LINK_DEFAULT_MINUTES = 60;

/** Fewest days that hold `totalSec` of video at `dailyMinutes` a day, or null past the longest plan. */
export function daysNeeded(totalSec: number, dailyMinutes: number): number | null {
  if (totalSec <= 0) return 1;
  for (let days = 1; days <= MAX_DURATION_DAYS; days++) {
    if (studyBudgetSeconds(days, dailyMinutes) >= totalSec) return days;
  }
  return null;
}

/** Starting values for a pasted playlist: an hour a day, and the days that takes. No level is asked. */
export function linkPlanDefaults(totalSec: number): { durationDays: string; dailyMinutes: number } {
  const days = daysNeeded(totalSec, LINK_DEFAULT_MINUTES) ?? MAX_DURATION_DAYS;
  return { durationDays: String(days), dailyMinutes: LINK_DEFAULT_MINUTES };
}

function wholeNumber(value: string): number | null {
  return /^\d{1,4}$/.test(value.trim()) ? Number(value.trim()) : null;
}

export interface LinkEstimate {
  /** "128 videos, 20 h 47 min: at 1 h 30 min a day that is about 20 days." Null until the time is valid. */
  line: string | null;
  /** Shown when the chosen days cannot hold the playlist, or the days are out of range. */
  warning: string | null;
  /** Both numbers are in range, so "Show my plan" may be pressed. */
  valid: boolean;
}

export function linkEstimate(input: {
  videoCount: number;
  totalSec: number;
  durationDays: string;
  /** Whole minutes from the time fields, or null while they are not valid (they show their own message). */
  dailyMinutes: number | null;
}): LinkEstimate {
  const days = wholeNumber(input.durationDays);
  const minutes = input.dailyMinutes;
  const videos = `${input.videoCount} ${input.videoCount === 1 ? "video" : "videos"}, ${formatDuration(input.totalSec)}`;

  if (minutes === null) return { line: null, warning: null, valid: false };
  const time = formatDailyTime(minutes);
  const needed = daysNeeded(input.totalSec, minutes);
  const line =
    needed === null
      ? `${videos}: at ${time} a day that is more than ${MAX_DURATION_DAYS} days.`
      : `${videos}: at ${time} a day that is about ${needed} ${needed === 1 ? "day" : "days"}.`;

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
      warning: `${days} ${days === 1 ? "day is" : "days are"} probably not enough. Choose about ${needed} days or more time a day, or leave out some sections in the next step.`,
      valid: true,
    };
  }
  return { line, warning: null, valid: true };
}
