import { AiProviderError, type LlmProvider, type LlmRequest } from './types'

/**
 * Usage caps. The counting happens in Postgres (consume_usage, migration 20261222090000),
 * shared by every server instance; the limits are named settings there. This file holds the
 * provider wrapper and the error types, so they can be tested without a database.
 */

export type UsageKind = 'ai_call' | 'plan_search' | 'youtube_search' | 'playlist_link'

/** AI001: the student's daily calls. AI002: today's calls for everyone. AI003: this month's. */
export type AiCapCode = 'AI001' | 'AI002' | 'AI003'
/** YT001: the student's daily searches. YT002: today's YouTube searches for everyone. */
export type SearchCapCode = 'YT001' | 'YT002'

/** An AI cap was reached; nothing was sent to the provider. */
export class AiCapError extends Error {
  constructor(readonly code: AiCapCode = 'AI001') {
    super(`AI limit reached (${code})`)
    this.name = 'AiCapError'
  }
}

/** YT003: the student's daily playlist-link checks. YT004: today's link checks for everyone. */
export type LinkCapCode = 'YT003' | 'YT004'

/** A playlist-link cap was reached; YouTube was not called. */
export class LinkCapError extends Error {
  constructor(readonly code: LinkCapCode) {
    super(`Playlist link limit reached (${code})`)
    this.name = 'LinkCapError'
  }
}

/** A playlist-search cap was reached; YouTube was not called. */
export class SearchCapError extends Error {
  constructor(readonly code: SearchCapCode) {
    super(`Search limit reached (${code})`)
    this.name = 'SearchCapError'
  }
}

export interface UsageCounter {
  /** Counts one use, or throws AiCapError / SearchCapError. Returns the counted row's id. */
  consume(kind: UsageKind): Promise<number>
  /** Stops one AI call from counting. Only for HTTP 402 (prepaid balance empty). */
  refundAiCall(id: number): Promise<void>
}

/** A new quiz needs up to 4 calls: the draft and the review, each with one retry. */
export const AI_CALLS_PER_QUIZ = 4

/**
 * Counts every model call (retries included) before it is made. A call the provider refuses
 * with HTTP 402 is given back, so an empty balance never uses up anyone's calls.
 */
export function withUsageCaps(provider: LlmProvider, counter: UsageCounter): LlmProvider {
  return {
    name: provider.name,
    async generate(request: LlmRequest): Promise<string> {
      const id = await counter.consume('ai_call')
      try {
        return await provider.generate(request)
      } catch (error) {
        if (error instanceof AiProviderError && error.category === 'balance') {
          // The refund failing must not hide the 402 from the student.
          await counter.refundAiCall(id).catch(() => undefined)
        }
        throw error
      }
    },
  }
}

// Re-exported so callers can tell a provider failure from a cap.
export { AiProviderError }
