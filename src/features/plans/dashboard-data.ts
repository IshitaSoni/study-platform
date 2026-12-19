import "server-only";
import type { DateString } from "@/lib/dates";
import { getPlanDetail } from "@/server/db/plans";
import { activeCard, type ActiveCard } from "./active-card";
import { planDates, scheduleContext } from "./overview";
import { doneOn } from "./plan-day";
import { toDayGoals } from "./schedule-view";
import type { PlanStatus } from "./status";

/** The active plan card's Continue and today's goal, read with the student's own session. */
export async function activeCardFor(userId: string, planId: string, today: DateString): Promise<ActiveCard | null> {
  const detail = await getPlanDetail(userId, planId);
  if (!detail || detail.plan.status !== "active") return null;
  const goals = toDayGoals(detail);
  const videos = detail.sections.flatMap((s) => s.videos);
  return activeCard({
    planId,
    goals,
    ctx: scheduleContext(detail.plan.status as PlanStatus, detail.changes, today),
    done: detail.completedVideoIds,
    order: [...new Set(videos.map((v) => v.id))],
    durations: new Map(videos.map((v) => [v.id, v.duration_seconds])),
    titles: new Map(videos.map((v) => [v.id, v.title])),
    ...planDates(detail.plan.start_date, detail.plan.duration_days, goals),
    doneOn: doneOn(videos.map((v) => v.id), detail.completedOn),
  });
}
