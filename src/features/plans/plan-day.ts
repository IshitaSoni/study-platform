import { diffDays, type DateString } from "@/lib/dates";
import { formatDuration, formatLongDate } from "./format";
import type { TodayGoal } from "./overview";

/** "Day N of T" and how the plan is going, in words. Pure; dates are in the student's timezone. */

const count = (n: number, unit: string) => `${n} ${n === 1 ? unit : `${unit}s`}`;

/**
 * N counts calendar days since the start, paused ones included. T is the plan's length in
 * its current schedule, so it changes when a resume moves the end date.
 */
export function planDayText(start: DateString, end: DateString, today: DateString): string {
  if (today < start) return `Starts on ${formatLongDate(start)}`;
  const day = diffDays(start, today) + 1;
  const total = diffDays(start, end) + 1;
  const left = total - day;
  const rest =
    left > 0 ? `${count(left, "day")} to go` : left === 0 ? "last day" : `${count(-left, "day")} past your planned end`;
  return `Day ${day} of ${total} · ${rest}`;
}

/** On track, or behind by the videos in the catch-up list. */
export function paceText(goal: Pick<TodayGoal, "catchUp" | "catchUpSeconds">): string {
  return goal.catchUp.length === 0
    ? "On track"
    : `Behind: ${count(goal.catchUp.length, "video")}, about ${formatDuration(goal.catchUpSeconds)}`;
}

/** The day the last of these videos was done, or null if one is not done yet. */
export function doneOn(videoIds: string[], completedOn: ReadonlyMap<string, DateString>): DateString | null {
  let last: DateString | null = null;
  for (const id of videoIds) {
    const day = completedOn.get(id);
    if (day === undefined) return null;
    if (last === null || day > last) last = day;
  }
  return last;
}

/** How the last video's day compares with the planned end. */
export function completionText(done: DateString, end: DateString): string {
  const early = diffDays(done, end);
  if (early === 0) return "You finished on time.";
  return `You finished ${count(Math.abs(early), "day")} ${early > 0 ? "early" : "late"}.`;
}

/** Shown for the rest of the day a plan is resumed after a pause that broke the streak. */
export function welcomeBackText(awayDays: number, end: DateString): string {
  return `You've been away ${count(awayDays, "day")}. Your plan now ends on ${formatLongDate(end)}.`;
}
