import { addDays, diffDays, startOfWeek, type DateString } from "@/lib/dates";
import type { StatusChange } from "../plans/timeline";

/**
 * Streak maths, over all of a student's plans at once. Pure; dates are already in the
 * student's timezone. Nothing about rest days or freezes is stored: every read works them
 * out again from the status history and the studied days, neither of which can be backdated.
 *
 * - A plan's streak is its number of consecutive kept days. A kept day is a studied day, or
 *   a missed day forgiven automatically, and a streak always starts with a studied day.
 * - A missed day is forgiven only while there is a streak to protect: first as the week's
 *   rest day (one per Monday-Sunday week), then as a freeze (if the last one was at least
 *   FREEZE_EVERY_DAYS earlier). Both are shared by all plans; if two plans need the same
 *   date, one rest day or freeze covers it for both.
 * - A missed day with nothing left to forgive it sets the streak to 0.
 * - A pause with at least one whole day in it sets the streak to 0. A shorter one is ignored:
 *   the day of the pause still needs a video, a rest day or a freeze.
 * - Today is never missed until it ends.
 * - Once every video is done, or the plan is finished, the streak keeps its value.
 */

export const FREEZE_EVERY_DAYS = 15;

export interface StreakPlan {
  id: string;
  /** The status history, oldest first. */
  changes: StatusChange[];
  /**
   * Days on which a video of this plan was completed. Quizzes: add the days a quiz was
   * taken here, once the database sets quiz_attempts.taken_at itself.
   */
  studiedDays: Iterable<DateString>;
  /** The day the last video was done, if every video is done. */
  doneOn: DateString | null;
}

/** 'open': today, not studied yet. Days on which the plan was not running have no state. */
export type DayState = "studied" | "rest" | "freeze" | "missed" | "paused" | "open";

export interface PlanStreak {
  current: number;
  best: number;
  days: Map<DateString, DayState>;
  /** Paused days just before a resume today, if the pause broke the streak; otherwise 0. */
  awayDays: number;
}

export interface StreakSummary {
  plans: Map<string, PlanStreak>;
  /** The best streak in any one plan. */
  bestStreak: number;
  /** Distinct days studied, across all plans. */
  totalDaysStudied: number;
}

/**
 * on         the plan was active, so the day can be missed
 * pause_day  the plan was paused on this day and stayed paused for at least a whole day
 * paused     a whole day of a pause
 */
type Role = "on" | "pause_day" | "paused";

/** What each day was for a plan, and the pause that a resume today ended, if it was a whole day or more. */
function rolesOf(plan: StreakPlan, today: DateString) {
  const roles = new Map<DateString, Role>();
  const set = (from: DateString, to: DateString, role: Role) => {
    for (let d = from; d <= to; d = addDays(d, 1)) roles.set(d, role);
  };
  const setPause = (from: DateString, to: DateString) => {
    set(from, from, "pause_day");
    set(addDays(from, 1), to, "paused");
  };
  let last: DateString | null = null;
  let activeFrom: DateString | null = null;
  let pausedFrom: DateString | null = null;
  let resumedAfter: DateString | null = null;

  for (const change of plan.changes) {
    // A change of timezone can date a later change earlier; history never goes back.
    const on: DateString = last !== null && change.changedOn < last ? last : change.changedOn;
    last = on;
    if (change.status === "active") {
      if (pausedFrom !== null && diffDays(pausedFrom, on) >= 2) {
        setPause(pausedFrom, addDays(on, -1));
        if (on === today) resumedAfter = pausedFrom;
      }
      pausedFrom = null;
      activeFrom ??= on;
    } else {
      if (activeFrom !== null) set(activeFrom, change.status === "paused" ? on : addDays(on, -1), "on");
      activeFrom = null;
      if (change.status === "paused") {
        pausedFrom ??= on;
      } else if (pausedFrom !== null) {
        if (on > pausedFrom) setPause(pausedFrom, addDays(on, -1));
        pausedFrom = null;
      }
    }
  }
  if (activeFrom !== null) set(activeFrom, today, "on");
  if (pausedFrom !== null) setPause(pausedFrom, today);

  if (plan.doneOn !== null) {
    for (const day of [...roles.keys()]) if (day > plan.doneOn) roles.delete(day);
    resumedAfter = null;
  }
  return { roles, resumedAfter };
}

export function buildStreaks(plans: StreakPlan[], today: DateString): StreakSummary {
  const walks = plans.map((plan) => {
    const streak: PlanStreak = { current: 0, best: 0, days: new Map(), awayDays: 0 };
    return { id: plan.id, studied: new Set(plan.studiedDays), ...rolesOf(plan, today), streak };
  });
  const allStudied = new Set(walks.flatMap((w) => [...w.studied]));
  let start = today;
  for (const { studied, roles } of walks) {
    for (const day of [...studied, ...roles.keys()]) if (day < start) start = day;
  }

  let restWeek: DateString | null = null;
  let lastFreeze: DateString | null = null;

  for (let day = start; day <= today; day = addDays(day, 1)) {
    /** What forgives this date: decided once, when the first plan needs it. */
    let cover: "rest" | "freeze" | "missed" | null = null;

    for (const { studied, roles, streak } of walks) {
      const role = roles.get(day);
      let state: DayState | null = null;
      if (studied.has(day)) {
        state = "studied";
        streak.current += 1;
      } else if (role === "paused" || role === "pause_day") {
        state = "paused";
        // Today is not a whole day yet.
        if (role === "paused" && day < today) streak.current = 0;
      } else if (role === "on" && day === today) {
        state = "open";
      } else if (role === "on" && streak.current === 0) {
        state = "missed";
      } else if (role === "on") {
        if (cover === null) {
          if (restWeek !== startOfWeek(day)) {
            cover = "rest";
            restWeek = startOfWeek(day);
          } else if (lastFreeze === null || diffDays(lastFreeze, day) >= FREEZE_EVERY_DAYS) {
            cover = "freeze";
            lastFreeze = day;
          } else {
            cover = "missed";
          }
        }
        state = cover;
        streak.current = cover === "missed" ? 0 : streak.current + 1;
      }
      if (state !== null) streak.days.set(day, state);
      streak.best = Math.max(streak.best, streak.current);
    }
  }

  for (const { resumedAfter, streak } of walks) {
    if (resumedAfter === null) continue;
    for (let d = resumedAfter; d < today; d = addDays(d, 1)) {
      if (streak.days.get(d) === "paused") streak.awayDays += 1;
    }
  }

  return {
    plans: new Map(walks.map((w) => [w.id, w.streak])),
    bestStreak: Math.max(0, ...walks.map((w) => w.streak.best)),
    totalDaysStudied: allStudied.size,
  };
}
