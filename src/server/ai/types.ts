/** Provider-neutral LLM interface. Swap Gemini for Claude (or anything else) without touching features. */

export interface LlmRequest {
  system: string
  user: string
  temperature?: number
  maxOutputTokens?: number
  /** Stops the call (for example at a deadline); the provider then throws a 'timeout' error. */
  signal?: AbortSignal
  /** Receives the call's token counts. Numbers and the model name only, never content. */
  onUsage?: (usage: AiUsage) => void
}

/** Token counts of one model call, as the provider reports them. Safe to log. */
export interface AiUsage {
  inputTokens: number
  /** Output tokens, including any thinking tokens the provider bills as output. */
  outputTokens: number
  /** The exact model version the provider says answered, if it says. */
  model: string | null
}

export interface LlmProvider {
  readonly name: string
  /** Returns the model's raw text reply. Callers that need JSON use generateValidated. */
  generate(request: LlmRequest): Promise<string>
}

/**
 * Why a provider call failed, in words the app can act on:
 * - busy: rate limited or overloaded (429, 503, 529); try again in a minute
 * - balance: the prepaid balance is empty (402); AI features pause until it is topped up
 * - auth: the API key is missing, invalid or not allowed (401, 403, or a key error on 400)
 * - model_not_found: the configured model name does not exist (404)
 * - bad_request: the provider refused the request itself (other 400s)
 * - server: the provider failed (other 5xx)
 * - network: the provider could not be reached
 * - timeout: our own deadline stopped the call
 * - blocked: the provider refused to answer this prompt
 * - empty: the provider answered with no text
 * - unknown: anything else
 */
export type AiFailureCategory =
  | 'busy'
  | 'balance'
  | 'auth'
  | 'model_not_found'
  | 'bad_request'
  | 'server'
  | 'network'
  | 'timeout'
  | 'blocked'
  | 'empty'
  | 'unknown'

/** Provider error codes that mean the key is wrong, sent by Gemini with HTTP 400. */
const KEY_ERROR_CODES = new Set(['API_KEY_INVALID', 'API_KEY_SERVICE_BLOCKED', 'PERMISSION_DENIED', 'UNAUTHENTICATED'])

/** Classify an HTTP failure from status and the provider's short error code (never its message). */
export function classifyAiFailure(status: number | undefined, code?: string): AiFailureCategory {
  if (status === undefined) return 'unknown'
  if (status === 429 || status === 503 || status === 529) return 'busy'
  if (status === 402) return 'balance'
  if (status === 401 || status === 403) return 'auth'
  if (status === 404) return 'model_not_found'
  if (status === 400) return code && KEY_ERROR_CODES.has(code) ? 'auth' : 'bad_request'
  if (status >= 500) return 'server'
  return 'unknown'
}

export interface AiProviderErrorDetails {
  /** Which provider failed, for example "gemini". */
  provider?: string
  /** The provider's short error code, for example RESOURCE_EXHAUSTED. Safe to log. */
  code?: string
  /** Set when the status alone does not say what happened (network, blocked, empty). */
  category?: AiFailureCategory
}

/**
 * The provider could not be reached or refused the request. Never includes API keys.
 * The message may contain provider text, so it is never shown to students or logged;
 * use `status`, `category` and `code` instead.
 */
export class AiProviderError extends Error {
  readonly provider?: string
  readonly code?: string
  readonly category: AiFailureCategory

  constructor(
    message: string,
    readonly status?: number,
    details: AiProviderErrorDetails = {},
  ) {
    super(message)
    this.name = 'AiProviderError'
    this.provider = details.provider
    this.code = details.code
    this.category = details.category ?? classifyAiFailure(status, details.code)
  }
}

/** A required AI setting is missing or unknown. The message names variables only, never values. */
export class AiConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AiConfigError'
  }
}

/** The model replied, but not with valid, schema-conforming JSON. */
export class AiOutputError extends Error {
  constructor(
    message: string,
    readonly raw?: string,
  ) {
    super(message)
    this.name = 'AiOutputError'
  }
}
