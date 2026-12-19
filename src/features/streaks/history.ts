import type { StreakHistory } from "@/server/db/streaks";
import type { StreakPlan } from "./streaks";

/** The loaded rows, grouped by plan for buildStreaks. Pure. */
export function toStreakPlans(history: StreakHistory): StreakPlan[] {
  return history.plans.map((plan) => {
    const days = history.completed.filter((c) => c.planId === plan.id).map((c) => c.day);
    // Progress can only be recorded for the plan's own videos, so the counts can be compared.
    const allDone = plan.videoCount > 0 && days.length >= plan.videoCount;
    return {
      id: plan.id,
      changes: history.changes.filter((c) => c.planId === plan.id),
      studiedDays: days,
      doneOn: allDone ? days.reduce((last, day) => (day > last ? day : last)) : null,
    };
  });
}
