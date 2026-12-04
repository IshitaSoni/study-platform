/** Provider-neutral LLM interface. Swap Gemini for Claude (or anything else) without touching features. */

export interface LlmRequest {
  system: string
  user: string
  temperature?: number
  maxOutputTokens?: number
}

export interface LlmProvider {
  readonly name: string
  /** Returns the model's raw text reply. Callers that need JSON use generateValidated. */
  generate(request: LlmRequest): Promise<string>
}

/** The provider could not be reached or refused the request. Never includes API keys. */
export class AiProviderError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = 'AiProviderError'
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
