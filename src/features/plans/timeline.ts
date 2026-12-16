import { addDays, diffDays, type DateString } from "@/lib/dates";
import { rebalanceSchedule, type Schedule, type ScheduleInput } from "./scheduler";
import type { PlanStatus } from "./status";

/**
 * What a plan's status history means for its schedule and for streaks. Pure.
 * The history comes from plan_status_changes, oldest first, with dates in the student's
 * timezone.
 */

export interface StatusChange {
  status: PlanStatus;
  changedOn: DateString;
}

/** Days on which a plan was active, both ends included. */
export interface ActivePeriod {
  from: DateString;
  to: DateString;
}

/**
 * The periods a plan was active, up to `today`. The day a plan is paused or finished is
 * not an active day, so pausing in the evening never leaves a missed day behind.
 * The day it is resumed is an active day.
 */
export function activePeriods(changes: StatusChange[], today: DateString): ActivePeriod[] {
  const periods: ActivePeriod[] = [];
  let openFrom: DateString | null = null;
  for (const change of changes) {
    if (change.status === "active") {
      openFrom ??= change.changedOn;
    } else if (openFrom !== null) {
      const to = addDays(change.changedOn, -1);
      if (to >= openFrom) periods.push({ from: openFrom, to });
      openFrom = null;
    }
  }
  if (openFrom !== null && today >= openFrom) periods.push({ from: openFrom, to: today });
  return periods;
}

/** How many days of its schedule a plan has used: the days it was active before today. */
export function activeDaysUsed(changes: StatusChange[], today: DateString): number {
  return activePeriods(changes, addDays(today, -1)).reduce(
    (sum, period) => sum + diffDays(period.from, period.to) + 1,
    0,
  );
}

/** The date of the latest pause, if the plan is paused now. */
export function pausedSince(changes: StatusChange[]): DateString | null {
  const last = changes.at(-1);
  return last?.status === "paused" ? last.changedOn : null;
}

/**
 * Whether a day can count as missed: only if some plan was active on it. Days when every
 * plan was paused or finished (or there was no plan) are never missed.
 */
export function makeIsPlanDay(periods: ActivePeriod[]): (day: DateString) => boolean {
  return (day) => periods.some((period) => day >= period.from && day <= period.to);
}

export interface ResumeInput {
  /** The plan as saved: every section and video, the original start and length. */
  schedule: ScheduleInput;
  completedVideoIds: Iterable<string>;
  /** Days of the plan used before the pause (see activeDaysUsed). */
  daysUsed: number;
  today: DateString;
  maxDurationDays: number;
}

export type ResumeResult =
  | {
      ok: true;
      schedule: Schedule;
      /** The plan's length after resuming; longer than before if the rest does not fit. */
      durationDays: number;
      extendedBy: number;
      endDate: DateString | null;
    }
  | { ok: false; message: string };

/**
 * The rest of a paused plan, from today: unfinished videos only, re-spread with
 * rebalanceSchedule over the days the plan had left when it was paused. If they no longer
 * fit (the student was behind before pausing), the plan is made longer by exactly the days
 * needed and the caller shows this before the student confirms. Nothing is dropped.
 */
export function resumeSchedule(input: ResumeInput): ResumeResult {
  const used = Math.min(input.daysUsed, input.schedule.durationDays);
  // Starting `used` days ago makes rebalanceSchedule count those days as gone, and
  // continues day numbers (and buffer days) where the plan stopped.
  const schedule = rebalanceSchedule(
    { ...input.schedule, startDate: addDays(input.today, -used) },
    input.completedVideoIds,
    input.today,
  );
  const durationDays = schedule.fits
    ? input.schedule.durationDays
    : used + schedule.daysNeeded;
  if (durationDays > input.maxDurationDays) {
    return {
      ok: false,
      message: `The rest of this plan needs ${schedule.daysNeeded} more days, which is longer than a plan can be. Mark it as finished and start a new plan instead.`,
    };
  }
  return {
    ok: true,
    schedule,
    durationDays,
    extendedBy: durationDays - input.schedule.durationDays,
    endDate: schedule.days.at(-1)?.date ?? null,
  };
}
