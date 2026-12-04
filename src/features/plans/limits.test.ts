import { describe, expect, it } from 'vitest'
import { canStartPlan, canTakeOnDemandQuiz, onDemandQuizzesRemaining } from './limits'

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
