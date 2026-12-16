/**
 * Playlist scoring. The LLM supplies relevance and level fit; everything else is measured.
 * Score is 0-100: relevance 45, duration fit 25, level fit 15, quality 15.
 */

export type LevelFit = 'too_basic' | 'good' | 'too_advanced'

export interface RankInput {
  /** 0-100, from the LLM. */
  relevance: number
  levelFit: LevelFit
  totalSec: number
  /** Seconds of video the student can cover in the plan (see studyBudgetSeconds). */
  budgetSec: number
  /** likes / views, 0-1, when known. */
  likeRatio?: number
  viewCount?: number
}

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max)

/** 1 when the playlist fits the budget; falls to 0 at twice the budget; mildly penalises very short ones. */
export function durationFit(totalSec: number, budgetSec: number): number {
  if (budgetSec <= 0) return 0
  const ratio = totalSec / budgetSec
  if (ratio <= 1) return Math.max(0.3, Math.sqrt(ratio))
  return Math.max(0, 1 - (ratio - 1))
}

const LEVEL_SCORE: Record<LevelFit, number> = { good: 1, too_basic: 0.4, too_advanced: 0.3 }

/** 0-1. Neutral (0.5) when nothing is known. */
export function qualityScore(likeRatio?: number, viewCount?: number): number {
  const parts: number[] = []
  if (likeRatio !== undefined) parts.push(clamp((likeRatio - 0.8) / 0.2, 0, 1))
  if (viewCount !== undefined && viewCount > 0) parts.push(clamp(Math.log10(viewCount) / 7, 0, 1))
  if (parts.length === 0) return 0.5
  return parts.reduce((a, b) => a + b, 0) / parts.length
}

export function playlistScore(input: RankInput): number {
  const score =
    45 * (clamp(input.relevance, 0, 100) / 100) +
    25 * durationFit(input.totalSec, input.budgetSec) +
    15 * LEVEL_SCORE[input.levelFit] +
    15 * qualityScore(input.likeRatio, input.viewCount)
  return Math.round(score * 10) / 10
}
