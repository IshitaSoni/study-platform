import { describe, expect, it } from 'vitest'
import { createClaudeProvider } from './claude'
import { createGeminiProvider } from './gemini'
import { AiConfigError, getProviderFromEnv } from './index'
import { AiProviderError } from './types'

interface Call {
  url: string
  init: { headers: Record<string, string>; body: string; method: string }
}

function fakeFetch(status: number, payload: unknown) {
  const calls: Call[] = []
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init as unknown as Call['init'] })
    return new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  return { calls, fetchFn }
}

describe('gemini provider', () => {
  it('sends the key in a header, asks for JSON, and returns the text', async () => {
    const { calls, fetchFn } = fakeFetch(200, { candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] })
    const provider = createGeminiProvider({ apiKey: 'SECRET-KEY', model: 'test-model', fetchFn })

    const text = await provider.generate({ system: 'be brief', user: 'hello', temperature: 0.1 })

    expect(text).toBe('{"ok":true}')
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('https://generativelanguage.googleapis.com/v1beta/models/test-model:generateContent')
    expect(calls[0].url).not.toContain('SECRET-KEY')
    expect(calls[0].init.headers['x-goog-api-key']).toBe('SECRET-KEY')
    const body = JSON.parse(calls[0].init.body)
    expect(body.systemInstruction.parts[0].text).toBe('be brief')
    expect(body.contents[0].parts[0].text).toBe('hello')
    expect(body.generationConfig.responseMimeType).toBe('application/json')
    expect(body.generationConfig.temperature).toBe(0.1)
  })

  it('joins multiple text parts', async () => {
    const { fetchFn } = fakeFetch(200, { candidates: [{ content: { parts: [{ text: '{"a":' }, { text: '1}' }] } }] })
    const provider = createGeminiProvider({ apiKey: 'k', model: 'm', fetchFn })
    expect(await provider.generate({ system: 's', user: 'u' })).toBe('{"a":1}')
  })

  it('raises a clear error on failure without leaking the key', async () => {
    const { fetchFn } = fakeFetch(429, { error: { message: 'Quota exceeded' } })
    const provider = createGeminiProvider({ apiKey: 'SECRET-KEY', model: 'm', fetchFn })
    await expect(provider.generate({ system: 's', user: 'u' })).rejects.toThrow('status 429')
    let message = ''
    try {
      await provider.generate({ system: 's', user: 'u' })
    } catch (error) {
      message = String((error as Error).message)
    }
    expect(message).toContain('Quota exceeded')
    expect(message).not.toContain('SECRET-KEY')
  })

  it('reports a blocked prompt', async () => {
    const { fetchFn } = fakeFetch(200, { promptFeedback: { blockReason: 'SAFETY' } })
    const provider = createGeminiProvider({ apiKey: 'k', model: 'm', fetchFn })
    await expect(provider.generate({ system: 's', user: 'u' })).rejects.toThrow('SAFETY')
  })

  it('records the status, category and Gemini error code', async () => {
    const { fetchFn } = fakeFetch(400, {
      error: { message: 'API key not valid', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] },
    })
    const error = await createGeminiProvider({ apiKey: 'k', model: 'm', fetchFn })
      .generate({ system: 's', user: 'u' })
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(AiProviderError)
    expect(error).toMatchObject({ provider: 'gemini', status: 400, code: 'API_KEY_INVALID', category: 'auth' })
  })

  it('reports an unreachable service as a network failure', async () => {
    const fetchFn = (async () => {
      throw new TypeError('fetch failed')
    }) as typeof fetch
    const error = await createGeminiProvider({ apiKey: 'k', model: 'm', fetchFn })
      .generate({ system: 's', user: 'u' })
      .catch((e: unknown) => e)
    expect(error).toMatchObject({ provider: 'gemini', category: 'network' })
  })
})

describe('claude provider', () => {
  it('calls the messages API with the right headers and body', async () => {
    const { calls, fetchFn } = fakeFetch(200, { content: [{ type: 'text', text: '{"ok":true}' }] })
    const provider = createClaudeProvider({ apiKey: 'SECRET-KEY', model: 'test-model', fetchFn })

    const text = await provider.generate({ system: 'be brief', user: 'hello' })

    expect(text).toBe('{"ok":true}')
    expect(calls[0].url).toBe('https://api.anthropic.com/v1/messages')
    expect(calls[0].init.headers['x-api-key']).toBe('SECRET-KEY')
    expect(calls[0].init.headers['anthropic-version']).toBe('2023-06-01')
    const body = JSON.parse(calls[0].init.body)
    expect(body.model).toBe('test-model')
    expect(body.system).toBe('be brief')
    expect(body.messages).toEqual([{ role: 'user', content: 'hello' }])
    expect(body.max_tokens).toBeGreaterThan(0)
  })

  it('ignores non-text blocks and raises on errors', async () => {
    const ok = fakeFetch(200, { content: [{ type: 'thinking' }, { type: 'text', text: 'hi' }] })
    expect(await createClaudeProvider({ apiKey: 'k', model: 'm', fetchFn: ok.fetchFn }).generate({ system: 's', user: 'u' })).toBe('hi')

    const bad = fakeFetch(401, { error: { message: 'invalid x-api-key' } })
    await expect(
      createClaudeProvider({ apiKey: 'k', model: 'm', fetchFn: bad.fetchFn }).generate({ system: 's', user: 'u' }),
    ).rejects.toThrow('status 401')
  })

  it('records an overloaded Claude service as busy', async () => {
    const { fetchFn } = fakeFetch(529, { error: { type: 'overloaded_error', message: 'Overloaded' } })
    const error = await createClaudeProvider({ apiKey: 'k', model: 'm', fetchFn })
      .generate({ system: 's', user: 'u' })
      .catch((e: unknown) => e)
    expect(error).toMatchObject({ provider: 'claude', status: 529, code: 'overloaded_error', category: 'busy' })
  })
})

describe('getProviderFromEnv', () => {
  it('defaults to Gemini and needs its key', () => {
    expect(getProviderFromEnv({ GEMINI_API_KEY: 'k', GEMINI_MODEL: 'm' }).name).toBe('gemini')
    expect(() => getProviderFromEnv({})).toThrow('GEMINI_API_KEY')
    expect(() => getProviderFromEnv({})).toThrow(AiConfigError)
  })

  it('has no built-in model name, so a retired model cannot be used by accident', () => {
    expect(() => getProviderFromEnv({ GEMINI_API_KEY: 'k' })).toThrow('GEMINI_MODEL')
    expect(() => getProviderFromEnv({ AI_PROVIDER: 'claude', ANTHROPIC_API_KEY: 'k' })).toThrow('ANTHROPIC_MODEL')
  })

  it('can switch to Claude with one variable', () => {
    const env = { AI_PROVIDER: 'claude', ANTHROPIC_API_KEY: 'k', ANTHROPIC_MODEL: 'm' }
    expect(getProviderFromEnv(env).name).toBe('claude')
    expect(() => getProviderFromEnv({ AI_PROVIDER: 'claude' })).toThrow('ANTHROPIC_API_KEY')
  })

  it('rejects unknown providers', () => {
    expect(() => getProviderFromEnv({ AI_PROVIDER: 'other' })).toThrow('Unknown AI_PROVIDER')
  })
})
