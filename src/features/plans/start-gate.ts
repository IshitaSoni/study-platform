import { toLocalDate } from "@/lib/dates";
import { formatLongDate } from "./format";
import { canCreateNewPlan, canSaveAnotherPlan, canStartPlan, newPlansMessage, type Tier } from "./limits";

/** The plan that is blocking a new one, so the student can be pointed to it. */
export interface ActivePlanRef {
  id: string;
  subject: string;
}

export type StartGate =
  | { allowed: true }
  | { allowed: false; plan: ActivePlanRef | null; message: string };

export function activePlanMessage(plan: ActivePlanRef): string {
  return `You already have an active plan: ${plan.subject}. Finish or pause it to start a new one.`;
}

export interface StartGateInput {
  tier: Tier;
  /** Active plans, oldest first. */
  activePlans: ActivePlanRef[];
  /** Active + paused plans. */
  savedPlanCount: number;
  /** When the student's recent plans were created (any status, deleted ones included). */
  planCreations: Date[];
  now: Date;
  /** The student's timezone, for the date in the message. */
  timeZone: string;
}

/**
 * Whether a student may start a new plan. The rules are in ./limits; this picks the
 * message and which plan is in the way. Order: the new-plans-per-30-days limit first
 * (nothing helps but waiting), then the saved-plan cap (pausing would not help), then
 * the one-active-plan rule. The database checks the same order (PL004, PL001, 23505).
 * Used by the new-plan page, every plan action and the save step, so they all agree.
 */
export function checkStartGate(input: StartGateInput): StartGate {
  const created = canCreateNewPlan(input.planCreations, input.now);
  if (!created.allowed) {
    const availableOn = formatLongDate(toLocalDate(created.availableAt, input.timeZone));
    return { allowed: false, plan: null, message: newPlansMessage(availableOn) };
  }
  const saved = canSaveAnotherPlan(input.savedPlanCount);
  if (!saved.allowed) return { allowed: false, plan: null, message: saved.reason };
  return checkActiveSlot(input.tier, input.activePlans);
}

/**
 * The active-plan rule alone (`canStartPlan`), naming the plan in the way. Resuming uses
 * this directly: it makes a plan active but does not add a saved plan.
 */
export function checkActiveSlot(tier: Tier, activePlans: ActivePlanRef[]): StartGate {
  const check = canStartPlan(tier, activePlans.length);
  if (check.allowed) return { allowed: true };
  const plan = activePlans[0] ?? null;
  return { allowed: false, plan, message: plan ? activePlanMessage(plan) : check.reason };
}
