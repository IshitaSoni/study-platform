import { MAX_PAUSED_PLANS, type Tier } from "./limits";
import { checkStartGate, type ActivePlanRef } from "./start-gate";

/**
 * Plan status changes: Pause, Resume and Mark as finished. Pure; the server action
 * gathers the context, and the database trigger enforces the same rules
 * (supabase/migrations/20261209090000_plan_status_changes.sql).
 *
 *   active -> paused      at most MAX_PAUSED_PLANS paused plans
 *   paused -> active      only if no other plan is active (the free-tier rule in limits.ts)
 *   active -> completed
 *   paused -> completed
 * A completed plan stays completed. 'abandoned' exists in the schema but is not used.
 */

export type PlanStatus = "active" | "paused" | "completed" | "abandoned";
export type PlanAction = "pause" | "resume" | "finish";

export interface TransitionContext {
  tier: Tier;
  /** The student's other active plans, oldest first (not the plan being changed). */
  otherActivePlans: ActivePlanRef[];
  /** How many other plans the student has paused. */
  otherPausedCount: number;
}

export type TransitionResult =
  | { ok: true; to: PlanStatus }
  | { ok: false; reason: "not_allowed" | "paused_limit" | "active_limit"; message: string };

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

  if (action === "pause" && context.otherPausedCount >= MAX_PAUSED_PLANS) {
    return {
      ok: false,
      reason: "paused_limit",
      message: `You can have up to ${MAX_PAUSED_PLANS} paused plans. Resume or finish one of them first.`,
    };
  }

  if (action === "resume") {
    // The same rule as starting a new plan.
    const gate = checkStartGate(context.tier, context.otherActivePlans);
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
  const open: TransitionContext = { tier: "paid", otherActivePlans: [], otherPausedCount: 0 };
  return (["resume", "pause", "finish"] as const).filter((action) => planTransition(status, action, open).ok);
}
