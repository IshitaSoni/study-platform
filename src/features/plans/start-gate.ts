import { canSaveAnotherPlan, canStartPlan, type Tier } from "./limits";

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

/**
 * Whether a student may start a new plan, given their active plans (oldest first) and how
 * many plans they have saved (active + paused). The rules are `canSaveAnotherPlan` and
 * `canStartPlan` in ./limits; this only adds which plan is in the way.
 * The saved-plan cap comes first: when it is reached, pausing the active plan would not help.
 * Used by the new-plan page, every plan action and the save step, so they all agree.
 */
export function checkStartGate(tier: Tier, activePlans: ActivePlanRef[], savedPlanCount: number): StartGate {
  const saved = canSaveAnotherPlan(savedPlanCount);
  if (!saved.allowed) return { allowed: false, plan: null, message: saved.reason };
  return checkActiveSlot(tier, activePlans);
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
