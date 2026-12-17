import { watchHref } from "@/features/hub/playback";
import type { DateString } from "@/lib/dates";
import { continueVideoId, todayGoal, todayText, type DayGoal, type ScheduleContext, type TodayText } from "./overview";

/** What the dashboard's active plan card shows besides the plan's details. */
export type ActiveCard =
  | { kind: "continue"; href: string; title: string; today: TodayText }
  | { kind: "all_done"; href: string };

export interface ActiveCardInput {
  planId: string;
  goals: DayGoal[];
  ctx: ScheduleContext;
  done: ReadonlySet<string>;
  /** The plan's videos in study order. */
  order: string[];
  durations: ReadonlyMap<string, number>;
  titles: ReadonlyMap<string, string>;
  start: DateString;
}

/**
 * "Continue: <next video>" into the hub with today's goal, or, once every video is done,
 * "Plan complete: finish it", which opens the plan page where Finish is.
 */
export function activeCard(input: ActiveCardInput): ActiveCard {
  const next = continueVideoId(input.goals, input.ctx, input.done, input.order);
  if (!next) return { kind: "all_done", href: `/plans/${input.planId}` };
  return {
    kind: "continue",
    href: watchHref(input.planId, next),
    title: input.titles.get(next) ?? "Next video",
    today: todayText(todayGoal(input.goals, input.ctx, input.done, input.durations), input.ctx, input.start),
  };
}
