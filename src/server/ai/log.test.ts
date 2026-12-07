import { afterEach, describe, expect, it, vi } from 'vitest'
import { aiFailureLogFields, logAiFailure, withFailureLog } from './log'
import { AiConfigError, AiProviderError, classifyAiFailure } from './types'

describe('classifyAiFailure', () => {
  it('treats rate limits and overload as busy', () => {
    expect(classifyAiFailure(429)).toBe('busy')
    expect(classifyAiFailure(503)).toBe('busy')
    expect(classifyAiFailure(529)).toBe('busy')
  })

  it('separates a bad key, an unknown model and other failures', () => {
    expect(classifyAiFailure(401)).toBe('auth')
    expect(classifyAiFailure(403)).toBe('auth')
    expect(classifyAiFailure(400, 'API_KEY_INVALID')).toBe('auth')
    expect(classifyAiFailure(400, 'INVALID_ARGUMENT')).toBe('bad_request')
    expect(classifyAiFailure(404)).toBe('model_not_found')
    expect(classifyAiFailure(500)).toBe('server')
    expect(classifyAiFailure(undefined)).toBe('unknown')
  })

  it('is applied to provider errors unless a category is given', () => {
    expect(new AiProviderError('x', 503).category).toBe('busy')
    expect(new AiProviderError('x', undefined, { category: 'network' }).category).toBe('network')
  })
})

describe('AI failure logging', () => {
  afterEach(() => vi.restoreAllMocks())

  it('logs provider, status, category and code only', () => {
    const error = new AiProviderError('Quota exceeded for SECRET-KEY: prompt text', 429, {
      provider: 'gemini',
      code: 'RESOURCE_EXHAUSTED',
    })
    expect(aiFailureLogFields(error)).toEqual({
      provider: 'gemini',
      status: 429,
      category: 'busy',
      code: 'RESOURCE_EXHAUSTED',
    })
  })

  it('drops a code that is not a short identifier', () => {
    const error = new AiProviderError('x', 400, { code: 'free text with spaces and a prompt' })
    expect(aiFailureLogFields(error).code).toBeNull()
  })

  it('logs a missing setting as setup without naming values', () => {
    expect(aiFailureLogFields(new AiConfigError('GEMINI_MODEL is not set'), 'gemini')).toEqual({
      provider: 'gemini',
      status: null,
      category: 'setup',
      code: null,
    })
  })

  it('never writes the message, key or prompt to the log', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    logAiFailure(new AiProviderError('SECRET-KEY in message: my prompt', 401, { provider: 'gemini' }), 'test')
    const written = JSON.stringify(warn.mock.calls)
    expect(written).toContain('"status":401')
    expect(written).toContain('"category":"auth"')
    expect(written).not.toContain('SECRET-KEY')
    expect(written).not.toContain('prompt')
  })

  it('logs a failed call once and rethrows it unchanged', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const failure = new AiProviderError('x', 503, { provider: 'gemini' })
    const provider = withFailureLog({
      name: 'gemini',
      generate: async () => {
        throw failure
      },
    })
    await expect(provider.generate({ system: 's', user: 'u' })).rejects.toBe(failure)
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('logs nothing when the call succeeds', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const provider = withFailureLog({ name: 'gemini', generate: async () => 'ok' })
    expect(await provider.generate({ system: 's', user: 'u' })).toBe('ok')
    expect(warn).not.toHaveBeenCalled()
  })
})
