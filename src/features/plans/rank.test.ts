import { describe, expect, it } from 'vitest'
import { durationFit, playlistScore, qualityScore } from './rank'
import { studyBudgetSeconds } from './scheduler'

const budget = studyBudgetSeconds(30, 60) // 26 study days x 48 minutes

describe('durationFit', () => {
  it('is 1 when the playlist exactly fits and 0 at twice the budget', () => {
    expect(durationFit(budget, budget)).toBe(1)
    expect(durationFit(budget * 2, budget)).toBe(0)
    expect(durationFit(budget * 3, budget)).toBe(0)
  })

  it('falls linearly between 1x and 2x the budget', () => {
    expect(durationFit(budget * 1.5, budget)).toBeCloseTo(0.5, 5)
  })

  it('mildly penalises playlists far shorter than the plan', () => {
    expect(durationFit(budget * 0.25, budget)).toBeLessThan(durationFit(budget * 0.9, budget))
    expect(durationFit(1, budget)).toBe(0.3)
  })

  it('is 0 with no budget', () => {
    expect(durationFit(1000, 0)).toBe(0)
  })
})

describe('qualityScore', () => {
  it('is neutral when nothing is known', () => {
    expect(qualityScore()).toBe(0.5)
  })

  it('rewards high like ratios and large view counts', () => {
    expect(qualityScore(0.99, 5_000_000)).toBeGreaterThan(qualityScore(0.85, 2_000))
    expect(qualityScore(0.7)).toBe(0)
  })
})

describe('playlistScore', () => {
  const base = { relevance: 80, levelFit: 'good' as const, totalSec: budget, budgetSec: budget }

  it('stays within 0 to 100', () => {
    const best = playlistScore({ ...base, relevance: 100, likeRatio: 1, viewCount: 1e9 })
    const worst = playlistScore({ relevance: 0, levelFit: 'too_advanced', totalSec: budget * 5, budgetSec: budget, likeRatio: 0, viewCount: 1 })
    expect(best).toBeLessThanOrEqual(100)
    expect(worst).toBeGreaterThanOrEqual(0)
    expect(best).toBeGreaterThan(worst)
  })

  it('prefers the more relevant playlist, all else equal', () => {
    expect(playlistScore({ ...base, relevance: 90 })).toBeGreaterThan(playlistScore({ ...base, relevance: 50 }))
  })

  it('prefers a playlist that fits over one that is far too long', () => {
    expect(playlistScore(base)).toBeGreaterThan(playlistScore({ ...base, totalSec: budget * 2 }))
  })

  it('prefers the right level', () => {
    expect(playlistScore(base)).toBeGreaterThan(playlistScore({ ...base, levelFit: 'too_advanced' }))
    expect(playlistScore(base)).toBeGreaterThan(playlistScore({ ...base, levelFit: 'too_basic' }))
  })
})
