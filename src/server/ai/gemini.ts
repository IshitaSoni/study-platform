import { AiProviderError, type LlmProvider, type LlmRequest } from './types'

export interface GeminiOptions {
  apiKey: string
  /** Check AI Studio for the current model names; set GEMINI_MODEL in the environment. */
  model: string
  baseUrl?: string
  /** Injectable for tests. */
  fetchFn?: typeof fetch
}

const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta'

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] } }[]
  promptFeedback?: { blockReason?: string }
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number }
  modelVersion?: string
  error?: { message?: string; status?: string; details?: { reason?: string }[] }
}

/** The most specific short code Gemini gives: a reason such as API_KEY_INVALID, else its status. */
function errorCode(error: GeminiResponse['error']): string | undefined {
  const reason = error?.details?.find((d) => typeof d.reason === 'string')?.reason
  return reason ?? error?.status
}

export function createGeminiProvider(options: GeminiOptions): LlmProvider {
  const baseUrl = options.baseUrl ?? DEFAULT_BASE_URL
  const doFetch = options.fetchFn ?? fetch

  return {
    name: 'gemini',
    async generate(request: LlmRequest): Promise<string> {
      const body = {
        systemInstruction: { parts: [{ text: request.system }] },
        contents: [{ role: 'user', parts: [{ text: request.user }] }],
        generationConfig: {
          temperature: request.temperature ?? 0.3,
          responseMimeType: 'application/json',
          ...(request.maxOutputTokens ? { maxOutputTokens: request.maxOutputTokens } : {}),
        },
      }

      // The key goes in a header, never in the URL, so it cannot leak into logs or error messages.
      let response: Response
      try {
        response = await doFetch(`${baseUrl}/models/${options.model}:generateContent`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': options.apiKey },
          body: JSON.stringify(body),
          signal: request.signal,
        })
      } catch {
        if (request.signal?.aborted) {
          throw new AiProviderError('Gemini call stopped at the deadline', undefined, { provider: 'gemini', category: 'timeout' })
        }
        throw new AiProviderError('Gemini could not be reached', undefined, { provider: 'gemini', category: 'network' })
      }

      const data = (await response.json().catch(() => ({}))) as GeminiResponse
      if (request.signal?.aborted) {
        throw new AiProviderError('Gemini call stopped at the deadline', undefined, { provider: 'gemini', category: 'timeout' })
      }
      if (response.ok && data.usageMetadata) {
        const usage = data.usageMetadata
        request.onUsage?.({
          inputTokens: usage.promptTokenCount ?? 0,
          outputTokens: (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0),
          model: typeof data.modelVersion === 'string' ? data.modelVersion : null,
        })
      }
      if (!response.ok) {
        const detail = data.error?.message ? `: ${data.error.message.slice(0, 200)}` : ''
        throw new AiProviderError(`Gemini request failed (status ${response.status})${detail}`, response.status, {
          provider: 'gemini',
          code: errorCode(data.error),
        })
      }

      const text = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('')
      if (text === '') {
        const reason = data.promptFeedback?.blockReason
        throw new AiProviderError(reason ? `Gemini returned no text (blocked: ${reason})` : 'Gemini returned no text', undefined, {
          provider: 'gemini',
          code: reason,
          category: reason ? 'blocked' : 'empty',
        })
      }
      return text
    },
  }
}
