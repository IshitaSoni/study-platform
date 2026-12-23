import { AiOutputError, type AiUsage, type LlmProvider } from './types'

/** Anything with a Zod-style safeParse. A Zod schema satisfies this. */
export interface Validator<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false; error: { message: string } }
}

/** Pull a JSON value out of a model reply, tolerating code fences and surrounding prose. */
export function extractJson(raw: string): unknown {
  const text = raw.trim()
  const candidates: string[] = []

  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fenced) candidates.push(fenced[1].trim())
  candidates.push(text)

  const starts = [text.indexOf('{'), text.indexOf('[')].filter((i) => i >= 0)
  const ends = [text.lastIndexOf('}'), text.lastIndexOf(']')].filter((i) => i >= 0)
  if (starts.length > 0 && ends.length > 0) {
    const start = Math.min(...starts)
    const end = Math.max(...ends)
    if (end > start) candidates.push(text.slice(start, end + 1))
  }

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate)
    } catch {
      // try the next candidate
    }
  }
  throw new AiOutputError('Model output was not valid JSON', raw)
}

export interface ValidatedRequest<T> {
  system: string
  user: string
  schema: Validator<T>
  /** Extra attempts after the first (default 1). Each retry tells the model what was wrong. */
  retries?: number
  temperature?: number
  /** Passed to every attempt: stops the call at a deadline. */
  signal?: AbortSignal
  /** Passed to every attempt: token counts only. */
  onUsage?: (usage: AiUsage) => void
}

/** Ask the model for JSON and return only output that passed the schema. Never returns unvalidated data. */
export async function generateValidated<T>(provider: LlmProvider, request: ValidatedRequest<T>): Promise<T> {
  const retries = request.retries ?? 1
  let user = request.user
  let lastError = 'unknown error'
  let lastRaw = ''

  for (let attempt = 0; attempt <= retries; attempt++) {
    const raw = await provider.generate({
      system: request.system,
      user,
      temperature: request.temperature,
      signal: request.signal,
      onUsage: request.onUsage,
    })
    lastRaw = raw
    try {
      const result = request.schema.safeParse(extractJson(raw))
      if (result.success) return result.data
      lastError = result.error.message
    } catch (error) {
      if (!(error instanceof AiOutputError)) throw error
      lastError = error.message
    }
    user = `${request.user}\n\nYour previous reply was rejected: ${lastError.slice(0, 500)}\nReply again with only valid JSON in the required format.`
  }
  throw new AiOutputError(`Model output failed validation after ${retries + 1} attempt(s): ${lastError.slice(0, 300)}`, lastRaw)
}
