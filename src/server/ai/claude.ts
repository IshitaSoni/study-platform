import { AiProviderError, type LlmProvider, type LlmRequest } from './types'

export interface ClaudeOptions {
  apiKey: string
  /** For example "claude-haiku-5-5"; set ANTHROPIC_MODEL in the environment. */
  model: string
  baseUrl?: string
  /** Injectable for tests. */
  fetchFn?: typeof fetch
}

const DEFAULT_BASE_URL = 'https://api.anthropic.com/v1'
const DEFAULT_MAX_TOKENS = 4096

interface ClaudeResponse {
  content?: { type: string; text?: string }[]
  error?: { message?: string }
}

export function createClaudeProvider(options: ClaudeOptions): LlmProvider {
  const baseUrl = options.baseUrl ?? DEFAULT_BASE_URL
  const doFetch = options.fetchFn ?? fetch

  return {
    name: 'claude',
    async generate(request: LlmRequest): Promise<string> {
      const response = await doFetch(`${baseUrl}/messages`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': options.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: options.model,
          max_tokens: request.maxOutputTokens ?? DEFAULT_MAX_TOKENS,
          temperature: request.temperature ?? 0.3,
          system: request.system,
          messages: [{ role: 'user', content: request.user }],
        }),
      })

      const data = (await response.json().catch(() => ({}))) as ClaudeResponse
      if (!response.ok) {
        const detail = data.error?.message ? `: ${data.error.message.slice(0, 200)}` : ''
        throw new AiProviderError(`Claude request failed (status ${response.status})${detail}`, response.status)
      }

      const text = (data.content ?? [])
        .filter((block) => block.type === 'text')
        .map((block) => block.text ?? '')
        .join('')
      if (text === '') throw new AiProviderError('Claude returned no text')
      return text
    },
  }
}
