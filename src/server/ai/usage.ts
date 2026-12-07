import { AiProviderError, type LlmProvider, type LlmRequest } from './types'

/**
 * Per-student daily caps, so free-tier limits and costs cannot run away.
 *
 * The limiter sits behind an interface. The in-memory version below is for development only:
 * it resets on restart and each server instance counts separately. Before deployment, add an
 * Upstash Redis implementation of UsageLimiter (see docs/PROGRESS.md).
 */

export interface UsageLimiter {
  /** Counts one use against `limit` for today (UTC). Does not count a refused use. */
  consume(key: string, limit: number): Promise<{ allowed: boolean; remaining: number }>
}

export const DAILY_CAPS = {
  /** Calls to the language model, retries included. */
  aiCalls: 30,
  /** Playlist searches (each can cost YouTube quota). */
  planSuggestions: 10,
} as const

export class MemoryUsageLimiter implements UsageLimiter {
  private counts = new Map<string, number>()

  constructor(private readonly now: () => number = Date.now) {}

  async consume(key: string, limit: number): Promise<{ allowed: boolean; remaining: number }> {
    const day = new Date(this.now()).toISOString().slice(0, 10)
    for (const stored of this.counts.keys()) {
      if (!stored.startsWith(day)) this.counts.delete(stored)
    }
    const slot = `${day}:${key}`
    const used = this.counts.get(slot) ?? 0
    if (used >= limit) return { allowed: false, remaining: 0 }
    this.counts.set(slot, used + 1)
    return { allowed: true, remaining: limit - used - 1 }
  }
}

/** The student has used today's allowance. */
export class AiCapError extends Error {
  constructor() {
    super('Daily AI limit reached')
    this.name = 'AiCapError'
  }
}

/** Wraps a provider so every model call counts against the student's daily cap. */
export function withDailyCap(
  provider: LlmProvider,
  limiter: UsageLimiter,
  userId: string,
  limit: number = DAILY_CAPS.aiCalls,
): LlmProvider {
  return {
    name: provider.name,
    async generate(request: LlmRequest): Promise<string> {
      const result = await limiter.consume(`ai:${userId}`, limit)
      if (!result.allowed) throw new AiCapError()
      return provider.generate(request)
    },
  }
}

// Re-exported so callers can tell a provider failure from a cap.
export { AiProviderError }

const holder = globalThis as { __studyUsageLimiter?: UsageLimiter }

/** One limiter per server process (kept across hot reloads in development). */
export function getUsageLimiter(): UsageLimiter {
  holder.__studyUsageLimiter ??= new MemoryUsageLimiter()
  return holder.__studyUsageLimiter
}
