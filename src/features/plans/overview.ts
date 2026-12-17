import { addDays, toLocalDate, type DateString } from "@/lib/dates";
import { formatDuration, formatLongDate } from "./format";
import type { PlanStatus } from "./status";
import type { StatusChange } from "./timeline";

/**
 * What the plan pages show: progress, today's goal, the state of each scheduled video and
 * the summary of a finished plan. Pure; dates are 'YYYY-MM-DD' in the student's timezone.
 */

export interface ScheduledItem {
  videoId: string;
  /** Set when a long video is split across days. */
  startSeconds: number | null;
  endSeconds: number | null;
}

export interface DayGoal {
  id: string;
  date: DateString;
  /** A catch-up and revision day: no new videos. */
  isBuffer: boolean;
  quizSectionId: string | null;
  items: ScheduledItem[];
}

/**
 * done         the video is marked done
 * today        scheduled for today
 * upcoming     scheduled for a later day
 * overdue      scheduled for an earlier day of the current schedule and not done
 * rescheduled  on a day from before the plan was last resumed; resuming moved it to a new day
 * paused       on or after the day the plan was paused; it gets a new day when the plan resumes
 */
export type ItemState = "done" | "today" | "upcoming" | "overdue" | "rescheduled" | "paused";

export interface ScheduleContext {
  today: DateString;
  status: PlanStatus;
  /** The day the plan was paused, if it is paused now. */
  pausedSince: DateString | null;
  /** The day the current schedule starts: when the plan started or was last resumed. */
  scheduleFrom: DateString | null;
}

export function scheduleContext(status: PlanStatus, changes: StatusChange[], today: DateString): ScheduleContext {
  const last = changes.at(-1);
  const lastActive = changes.findLast((c) => c.status === "active");
  return {
    today,
    status,
    pausedSince: status === "paused" && last?.status === "paused" ? last.changedOn : null,
    scheduleFrom: lastActive?.changedOn ?? null,
  };
}

export function itemState(date: DateString, done: boolean, ctx: ScheduleContext): ItemState {
  if (done) return "done";
  if (ctx.pausedSince && date >= ctx.pausedSince) return "paused";
  if (ctx.scheduleFrom && date < ctx.scheduleFrom) return "rescheduled";
  // While paused, nothing is due today: compare with the day the plan was paused.
  const reference = ctx.pausedSince ?? ctx.today;
  if (date < reference) return "overdue";
  if (date === ctx.today) return "today";
  return "upcoming";
}

export interface Progress {
  done: number;
  total: number;
  /** Whole percent, rounded down, so 100 only when every video is done. */
  percent: number;
}

export function planProgress(videoIds: string[], done: ReadonlySet<string>): Progress {
  const unique = [...new Set(videoIds)];
  const doneCount = unique.filter((id) => done.has(id)).length;
  return {
    done: doneCount,
    total: unique.length,
    percent: unique.length === 0 ? 0 : Math.floor((doneCount / unique.length) * 100),
  };
}

/** Seconds of study for one scheduled item: its part, or the whole video. */
export function itemSeconds(item: ScheduledItem, durations: ReadonlyMap<string, number>): number {
  if (item.startSeconds !== null && item.endSeconds !== null) {
    return Math.max(0, item.endSeconds - item.startSeconds);
  }
  return durations.get(item.videoId) ?? 0;
}

export interface GoalItem {
  item: ScheduledItem;
  date: DateString;
  state: ItemState;
  seconds: number;
}

export interface TodayGoal {
  /** Today's day in the schedule, or null if none (before the start, after the end, paused). */
  day: DayGoal | null;
  items: GoalItem[];
  /** Seconds of today's videos still to watch. */
  secondsLeft: number;
  /** Earlier videos of the current schedule that are not done. */
  catchUp: GoalItem[];
  catchUpSeconds: number;
}

export function todayGoal(
  goals: DayGoal[],
  ctx: ScheduleContext,
  done: ReadonlySet<string>,
  durations: ReadonlyMap<string, number>,
): TodayGoal {
  const toItem = (goal: DayGoal) => (item: ScheduledItem): GoalItem => ({
    item,
    date: goal.date,
    state: itemState(goal.date, done.has(item.videoId), ctx),
    seconds: itemSeconds(item, durations),
  });
  const day = ctx.status === "active" ? goals.find((g) => g.date === ctx.today) ?? null : null;
  const items = day ? day.items.map(toItem(day)) : [];
  const catchUp = goals.flatMap((g) => g.items.map(toItem(g))).filter((i) => i.state === "overdue");
  const sum = (list: GoalItem[]) => list.reduce((total, i) => total + i.seconds, 0);
  return {
    day,
    items,
    secondsLeft: sum(items.filter((i) => i.state !== "done")),
    catchUp,
    catchUpSeconds: sum(catchUp),
  };
}

/** The video Continue opens: the earliest one in the current schedule that is not done. */
export function nextVideoId(goals: DayGoal[], ctx: ScheduleContext, done: ReadonlySet<string>): string | null {
  for (const goal of [...goals].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const item of goal.items) {
      const state = itemState(goal.date, done.has(item.videoId), ctx);
      if (state === "overdue" || state === "today" || state === "upcoming") return item.videoId;
    }
  }
  return null;
}

/** First and last day of the schedule (the last day moves when a resumed plan gets longer). */
export function planDates(startDate: DateString, durationDays: number, goals: DayGoal[]) {
  const dates = goals.map((g) => g.date).sort();
  return {
    start: dates[0] && dates[0] < startDate ? dates[0] : startDate,
    end: dates.at(-1) ?? addDays(startDate, durationDays - 1),
  };
}

/** The day each section's quiz is scheduled. */
export function quizDays(goals: DayGoal[]): Map<string, DateString> {
  const days = new Map<string, DateString>();
  for (const goal of goals) {
    if (goal.quizSectionId && !days.has(goal.quizSectionId)) days.set(goal.quizSectionId, goal.date);
  }
  return days;
}

export interface SummaryStats {
  progress: Progress;
  sectionsFinished: number;
  sectionsTotal: number;
  /** Distinct days, in the student's timezone, on which a video of this plan was marked done. */
  daysStudied: number;
}

export function planSummary(
  sections: { videoIds: string[] }[],
  done: ReadonlySet<string>,
  completedAt: (string | Date)[],
  timeZone: string,
): SummaryStats {
  const withVideos = sections.filter((s) => s.videoIds.length > 0);
  return {
    progress: planProgress(sections.flatMap((s) => s.videoIds), done),
    sectionsFinished: withVideos.filter((s) => s.videoIds.every((id) => done.has(id))).length,
    sectionsTotal: withVideos.length,
    daysStudied: new Set(completedAt.map((at) => toLocalDate(at, timeZone))).size,
  };
}

/**
 * The video Continue opens: the next one due in the current schedule (nextVideoId), or, if
 * none is scheduled, the first unfinished video in study order. Null when every video is done.
 */
export function continueVideoId(
  goals: DayGoal[],
  ctx: ScheduleContext,
  done: ReadonlySet<string>,
  order: string[],
): string | null {
  return nextVideoId(goals, ctx, done) ?? order.find((id) => !done.has(id)) ?? null;
}

const videoCount = (n: number) => `${n} ${n === 1 ? "video" : "videos"}`;

export interface TodayText {
  /** One line about today: videos and minutes left, a catch-up day, or why there is nothing. */
  summary: string;
  /** Videos from earlier days still to do, if any. */
  catchUp: string | null;
}

/** Today's goal in words, for the plan page and the dashboard card. `start` is the plan's first day. */
export function todayText(goal: TodayGoal, ctx: ScheduleContext, start: DateString): TodayText {
  const left = goal.items.filter((i) => i.state !== "done").length;
  let summary: string;
  if (goal.day?.isBuffer) summary = "Catch-up and revision day. No new videos today.";
  else if (goal.day && goal.items.length > 0)
    summary =
      left > 0
        ? `${videoCount(left)} left today, about ${formatDuration(goal.secondsLeft)}.`
        : "Today's videos are done.";
  else if (ctx.today < start) summary = `Your plan starts on ${formatLongDate(start)}.`;
  else summary = "No new videos are scheduled today.";

  const catchUp =
    goal.catchUp.length > 0
      ? `Catch-up: ${videoCount(goal.catchUp.length)} from earlier days, about ${formatDuration(goal.catchUpSeconds)}.`
      : null;
  return { summary, catchUp };
}
