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
  error?: { message?: string }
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
      const response = await doFetch(`${baseUrl}/models/${options.model}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': options.apiKey },
        body: JSON.stringify(body),
      })

      const data = (await response.json().catch(() => ({}))) as GeminiResponse
      if (!response.ok) {
        const detail = data.error?.message ? `: ${data.error.message.slice(0, 200)}` : ''
        throw new AiProviderError(`Gemini request failed (status ${response.status})${detail}`, response.status)
      }

      const text = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('')
      if (text === '') {
        const reason = data.promptFeedback?.blockReason
        throw new AiProviderError(reason ? `Gemini returned no text (blocked: ${reason})` : 'Gemini returned no text')
      }
      return text
    },
  }
}
