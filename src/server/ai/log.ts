import { AiConfigError, AiProviderError, type LlmProvider, type LlmRequest } from './types'

/**
 * What may be logged about a failed AI call: which provider, the HTTP status, the category
 * and the provider's short error code. Never the key, the prompt, the reply, the provider's
 * message text or anything about the student.
 */
export interface AiFailureLogFields {
  provider: string
  status: number | null
  category: string
  code: string | null
}

/** Short codes only: anything longer or with unusual characters is dropped rather than logged. */
function safeCode(code: string | undefined): string | null {
  return code && /^[A-Za-z0-9_.-]{1,64}$/.test(code) ? code : null
}

export function aiFailureLogFields(error: unknown, provider = 'unknown'): AiFailureLogFields {
  if (error instanceof AiProviderError) {
    return {
      provider: error.provider ?? provider,
      status: error.status ?? null,
      category: error.category,
      code: safeCode(error.code),
    }
  }
  if (error instanceof AiConfigError) {
    return { provider, status: null, category: 'setup', code: null }
  }
  return { provider, status: null, category: 'unknown', code: null }
}

/** One line in the server log. `where` is a fixed label from our code, such as "rank-playlists". */
export function logAiFailure(error: unknown, where: string, provider?: string): void {
  console.warn('[ai] call failed', { where, ...aiFailureLogFields(error, provider) })
}

/** Logs every failed call of `provider`, then rethrows the error unchanged. */
export function withFailureLog(provider: LlmProvider): LlmProvider {
  return {
    name: provider.name,
    async generate(request: LlmRequest): Promise<string> {
      try {
        return await provider.generate(request)
      } catch (error) {
        logAiFailure(error, 'generate', provider.name)
        throw error
      }
    },
  }
}
