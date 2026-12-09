/**
 * Free-tier limits. The limit sits on what costs money to run (AI generation),
 * never on what builds the habit (notes, streaks, progress).
 * Enforce these on the server; never trust the browser.
 */

export type Tier = 'free' | 'paid'

export const FREE_LIMITS = {
  activePlans: 1,
  onDemandQuizzesPerWeek: 3,
} as const

/**
 * Saved plans per student (active + paused; completed plans do not count), for every
 * tier. Pausing frees the active slot, so this stops a student from parking unlimited
 * plans. Also enforced when a plan is inserted, by the trigger in
 * supabase/migrations/20261209090000_plan_status_changes.sql; change both together.
 */
export const MAX_SAVED_PLANS = 3

export const SAVED_PLANS_MESSAGE = `You have ${MAX_SAVED_PLANS} saved plans. Finish one to start another.`

/** Only a new plan adds a saved plan; pausing and resuming keep the count. */
export function canSaveAnotherPlan(savedPlanCount: number): LimitCheck {
  if (savedPlanCount < MAX_SAVED_PLANS) return { allowed: true }
  return { allowed: false, reason: SAVED_PLANS_MESSAGE }
}

export type LimitCheck = { allowed: true } | { allowed: false; reason: string }

/** The limit applies to starting a second plan, never to finishing the first. */
export function canStartPlan(tier: Tier, activePlanCount: number): LimitCheck {
  if (tier === 'paid' || activePlanCount < FREE_LIMITS.activePlans) return { allowed: true }
  return {
    allowed: false,
    reason: `Free accounts can have ${FREE_LIMITS.activePlans} active plan at a time. Finish or archive your current plan to start a new one.`,
  }
}

/** Remaining extra quizzes this week (Monday to Sunday). Infinity for paid accounts. */
export function onDemandQuizzesRemaining(tier: Tier, usedThisWeek: number): number {
  if (tier === 'paid') return Number.POSITIVE_INFINITY
  return Math.max(0, FREE_LIMITS.onDemandQuizzesPerWeek - usedThisWeek)
}

export function canTakeOnDemandQuiz(tier: Tier, usedThisWeek: number): LimitCheck {
  if (onDemandQuizzesRemaining(tier, usedThisWeek) > 0) return { allowed: true }
  return {
    allowed: false,
    reason: `Free accounts get ${FREE_LIMITS.onDemandQuizzesPerWeek} extra quizzes a week. Your section-end quizzes are still included.`,
  }
}
