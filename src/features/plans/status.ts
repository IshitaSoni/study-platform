import type { Tier } from "./limits";
import { checkActiveSlot, type ActivePlanRef } from "./start-gate";

/**
 * Plan status changes: Pause, Resume and Mark as finished. Pure; the server action
 * gathers the context, and the database trigger enforces the same rules
 * (supabase/migrations/20261209090000_plan_status_changes.sql).
 *
 *   active -> paused
 *   paused -> active      only if no other plan is active (the free-tier rule in limits.ts)
 *   active -> completed
 *   paused -> completed
 * A completed plan stays completed. 'abandoned' exists in the schema but is not used.
 * None of these adds a saved plan, so the saved-plan cap (MAX_SAVED_PLANS) applies only
 * to starting a new plan (start-gate.ts), never here.
 */

export type PlanStatus = "active" | "paused" | "completed" | "abandoned";
export type PlanAction = "pause" | "resume" | "finish";

export interface TransitionContext {
  tier: Tier;
  /** The student's other active plans, oldest first (not the plan being changed). */
  otherActivePlans: ActivePlanRef[];
}

export type TransitionResult =
  | { ok: true; to: PlanStatus }
  | { ok: false; reason: "not_allowed" | "active_limit"; message: string };

const NOT_ALLOWED: Record<PlanAction, string> = {
  pause: "Only an active plan can be paused.",
  resume: "Only a paused plan can be resumed.",
  finish: "This plan is already finished.",
};

const TARGET: Record<PlanAction, { from: PlanStatus[]; to: PlanStatus }> = {
  pause: { from: ["active"], to: "paused" },
  resume: { from: ["paused"], to: "active" },
  finish: { from: ["active", "paused"], to: "completed" },
};

export function planTransition(
  current: PlanStatus,
  action: PlanAction,
  context: TransitionContext,
): TransitionResult {
  const { from, to } = TARGET[action];
  if (!from.includes(current)) {
    return { ok: false, reason: "not_allowed", message: NOT_ALLOWED[action] };
  }

  if (action === "resume") {
    // The active-plan rule from starting a new plan; resuming adds no saved plan.
    const gate = checkActiveSlot(context.tier, context.otherActivePlans);
    if (!gate.allowed) {
      return {
        ok: false,
        reason: "active_limit",
        message: gate.plan
          ? `You already have an active plan: ${gate.plan.subject}. Finish or pause it to resume this one.`
          : gate.message,
      };
    }
  }

  return { ok: true, to };
}

/** Buttons to show for a plan. The limits are checked when one is pressed. */
export function availableActions(status: PlanStatus): PlanAction[] {
  const open: TransitionContext = { tier: "paid", otherActivePlans: [] };
  return (["resume", "pause", "finish"] as const).filter((action) => planTransition(status, action, open).ok);
}
