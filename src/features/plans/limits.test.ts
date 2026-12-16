import { describe, expect, it } from 'vitest'
import {
  MAX_NEW_PLANS,
  NEW_PLAN_WINDOW_DAYS,
  canCreateNewPlan,
  canStartPlan,
  canTakeOnDemandQuiz,
  newPlansMessage,
  onDemandQuizzesRemaining,
} from './limits'

describe('free tier limits', () => {
  it('allows a first plan but blocks a second for free accounts', () => {
    expect(canStartPlan('free', 0).allowed).toBe(true)
    expect(canStartPlan('free', 1).allowed).toBe(false)
  })

  it('never limits paid accounts', () => {
    expect(canStartPlan('paid', 5).allowed).toBe(true)
    expect(canTakeOnDemandQuiz('paid', 100).allowed).toBe(true)
    expect(onDemandQuizzesRemaining('paid', 100)).toBe(Number.POSITIVE_INFINITY)
  })

  it('gives free accounts 3 extra quizzes a week', () => {
    expect(onDemandQuizzesRemaining('free', 0)).toBe(3)
    expect(onDemandQuizzesRemaining('free', 2)).toBe(1)
    expect(onDemandQuizzesRemaining('free', 3)).toBe(0)
    expect(onDemandQuizzesRemaining('free', 9)).toBe(0)
    expect(canTakeOnDemandQuiz('free', 2).allowed).toBe(true)
    expect(canTakeOnDemandQuiz('free', 3).allowed).toBe(false)
  })

  it('explains the block in plain words', () => {
    const result = canStartPlan('free', 1)
    expect(result.allowed).toBe(false)
    if (!result.allowed) expect(result.reason).toContain('1 active plan')
  })
})

describe('new plans per rolling 30 days', () => {
  const now = new Date('2027-01-15T12:00:00Z')
  const DAY = 86_400_000
  const ago = (days: number, extraMs = 0) => new Date(now.getTime() - days * DAY + extraMs)

  it('uses 5 plans in 30 days', () => {
    expect(MAX_NEW_PLANS).toBe(5)
    expect(NEW_PLAN_WINDOW_DAYS).toBe(30)
  })

  it('allows plans until 5 were created in the window, and says how many are left', () => {
    expect(canCreateNewPlan([], now)).toEqual({ allowed: true, remaining: 5 })
    expect(canCreateNewPlan([1, 2, 3, 4].map((d) => ago(d)), now)).toEqual({ allowed: true, remaining: 1 })
  })

  it('refuses the 6th and gives when the oldest of the 5 leaves the window', () => {
    const result = canCreateNewPlan([1, 9, 20, 3, 4].map((d) => ago(d)), now) // any order
    expect(result).toEqual({ allowed: false, availableAt: new Date(ago(20).getTime() + 30 * DAY) })
  })

  it('counts a plan while it is less than 30 days old, like the database', () => {
    const fourRecent = [1, 2, 3, 4].map((d) => ago(d))
    // Exactly 30 days old no longer counts (created_at > now() - 30 days).
    expect(canCreateNewPlan([...fourRecent, ago(30)], now).allowed).toBe(true)
    expect(canCreateNewPlan([...fourRecent, ago(30, 1)], now).allowed).toBe(false)
  })

  it('ignores older plans, however many', () => {
    const old = Array.from({ length: 20 }, (_, i) => ago(31 + i))
    expect(canCreateNewPlan([...old, ago(1)], now)).toEqual({ allowed: true, remaining: 4 })
  })

  it('with more than 5 in the window (added by hand), waits until only 4 remain', () => {
    const result = canCreateNewPlan([1, 2, 3, 4, 5, 6, 7].map((d) => ago(d)), now)
    // 7 in the window: the 3 oldest (7, 6 and 5 days ago) must age out; the last of them is 5 days ago.
    expect(result).toEqual({ allowed: false, availableAt: new Date(ago(5).getTime() + 30 * DAY) })
  })

  it('writes the message with the given date', () => {
    expect(newPlansMessage('25 January 2027')).toBe(
      "You've created 5 plans in the last 30 days. You can create another on 25 January 2027.",
    )
  })
})
