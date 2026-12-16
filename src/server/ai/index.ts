import { createClaudeProvider } from './claude'
import { createGeminiProvider } from './gemini'
import { withFailureLog } from './log'
import { AiConfigError, type LlmProvider } from './types'

export * from './types'
export { generateValidated, extractJson, type Validator } from './structured'
export { aiFailureLogFields, logAiFailure } from './log'

type Env = Record<string, string | undefined>

/**
 * Pick the LLM provider from environment variables.
 *   AI_PROVIDER=gemini (default) | claude
 *   GEMINI_API_KEY, GEMINI_MODEL (required; check AI Studio for current names)
 *   ANTHROPIC_API_KEY, ANTHROPIC_MODEL (required if AI_PROVIDER=claude)
 * Every failed call is logged on the server by status and category (see ./log).
 */
export function getProviderFromEnv(env: Env = process.env): LlmProvider {
  const which = (env.AI_PROVIDER ?? 'gemini').trim().toLowerCase()

  if (which === 'gemini') {
    const apiKey = env.GEMINI_API_KEY
    if (!apiKey) throw new AiConfigError('GEMINI_API_KEY is not set')
    // No built-in default: model names retire, so the model always comes from the environment.
    if (!env.GEMINI_MODEL) throw new AiConfigError('GEMINI_MODEL is not set')
    return withFailureLog(createGeminiProvider({ apiKey, model: env.GEMINI_MODEL }))
  }
  if (which === 'claude') {
    const apiKey = env.ANTHROPIC_API_KEY
    if (!apiKey) throw new AiConfigError('ANTHROPIC_API_KEY is not set')
    if (!env.ANTHROPIC_MODEL) throw new AiConfigError('ANTHROPIC_MODEL is not set')
    return withFailureLog(createClaudeProvider({ apiKey, model: env.ANTHROPIC_MODEL }))
  }
  throw new AiConfigError(`Unknown AI_PROVIDER "${which}". Use "gemini" or "claude".`)
}
