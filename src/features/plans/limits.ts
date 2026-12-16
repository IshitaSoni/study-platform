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

/**
 * New plans per student in any rolling window, for every tier, counting plans of every
 * status (and deleted ones). Without it, finishing plans would free places in the
 * saved-plan cap without end, and every new plan spends YouTube quota and AI calls.
 * Also enforced when a plan is inserted, by the trigger in
 * supabase/migrations/20261214090000_new_plans_per_30_days.sql; change both together.
 */
export const MAX_NEW_PLANS = 5
export const NEW_PLAN_WINDOW_DAYS = 30

const NEW_PLAN_WINDOW_MS = NEW_PLAN_WINDOW_DAYS * 86_400_000

export type NewPlanCheck = { allowed: true; remaining: number } | { allowed: false; availableAt: Date }

/**
 * Whether a student may create a plan now, given when their plans were created (any
 * order; older ones are ignored). A plan counts while it is less than the window old,
 * like the database (created_at > now() - 30 days). When refused, `availableAt` is when
 * enough of them have aged out to allow one more.
 */
export function canCreateNewPlan(createdAt: Date[], now: Date): NewPlanCheck {
  const windowStart = now.getTime() - NEW_PLAN_WINDOW_MS
  const recent = createdAt
    .map((d) => d.getTime())
    .filter((t) => t > windowStart)
    .sort((a, b) => a - b)
  if (recent.length < MAX_NEW_PLANS) return { allowed: true, remaining: MAX_NEW_PLANS - recent.length }
  // The oldest drop out first; one more plan is allowed once all but MAX_NEW_PLANS - 1 have.
  return { allowed: false, availableAt: new Date(recent[recent.length - MAX_NEW_PLANS] + NEW_PLAN_WINDOW_MS) }
}

/** `availableOn` is a date already formatted for the student, in their timezone. */
export function newPlansMessage(availableOn: string): string {
  return `You've created ${MAX_NEW_PLANS} plans in the last ${NEW_PLAN_WINDOW_DAYS} days. You can create another on ${availableOn}.`
}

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
