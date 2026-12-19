import { addDays, daysInMonth, type DateString } from "@/lib/dates";
import type { DayState, PlanStreak } from "./streaks";

/** The month view of one plan's streak. Pure. A month is 'YYYY-MM'. */
export type Month = string;

/** 'none': the plan was not running (before it, after it, or after its last video). */
export type CellStatus = Exclude<DayState, "open"> | "today" | "upcoming" | "none";

export interface CalendarCell {
  day: DateString;
  status: CellStatus;
  isToday: boolean;
}

export const monthOf = (day: DateString): Month => day.slice(0, 7);

export function shiftMonth(month: Month, by: number): Month {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m - 1 + by, 1)).toISOString().slice(0, 7);
}

/** `upcomingTo`: the plan's planned last day while it is active, or null. */
export function monthCells(
  days: PlanStreak["days"],
  month: Month,
  today: DateString,
  upcomingTo: DateString | null,
): CalendarCell[] {
  const [year, m] = month.split("-").map(Number);
  return Array.from({ length: daysInMonth(year, m) }, (_, i) => {
    const day = addDays(`${month}-01`, i);
    const state = day > today ? undefined : days.get(day);
    let status: CellStatus = "none";
    if (state !== undefined) status = state === "open" ? "today" : state;
    else if (day > today && upcomingTo !== null && day <= upcomingTo) status = "upcoming";
    return { day, status, isToday: day === today };
  });
}

/** The months the calendar covers: from the plan's first day to its last one. */
export function monthRange(
  days: PlanStreak["days"],
  today: DateString,
  upcomingTo: DateString | null,
): { first: Month; last: Month } {
  const sorted = [...days.keys()].sort();
  const first = sorted[0] ?? today;
  let last = sorted.at(-1) ?? today;
  if (upcomingTo !== null && upcomingTo > last) last = upcomingTo;
  return { first: monthOf(first), last: monthOf(last) };
}

/** The month to show: the one asked for if it is valid, else this month, kept in range. */
export function pickMonth(asked: unknown, range: { first: Month; last: Month }, today: DateString): Month {
  const month = typeof asked === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) ? asked : monthOf(today);
  if (month < range.first) return range.first;
  return month > range.last ? range.last : month;
}

/** 1 (Monday) to 7 (Sunday). */
export function weekdayNumber(day: DateString): number {
  return ((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
}
