import { describe, expect, it } from 'vitest'
import { extractJson, generateValidated, type Validator } from './structured'
import type { LlmProvider, LlmRequest } from './types'

/** A tiny validator standing in for a Zod schema: needs {"n": number}. */
const needsNumber: Validator<{ n: number }> = {
  safeParse(value) {
    const n = (value as { n?: unknown } | null)?.n
    return typeof n === 'number' ? { success: true, data: { n } } : { success: false, error: { message: 'n must be a number' } }
  },
}

function scripted(replies: string[]) {
  const requests: LlmRequest[] = []
  const provider: LlmProvider = {
    name: 'fake',
    async generate(request) {
      requests.push(request)
      const reply = replies[Math.min(requests.length - 1, replies.length - 1)]
      return reply
    },
  }
  return { provider, requests }
}

describe('extractJson', () => {
  it('parses plain JSON', () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 })
  })

  it('parses JSON inside a code fence', () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 })
  })

  it('finds JSON surrounded by prose', () => {
    expect(extractJson('Sure! Here you go: {"a":[1,2]} Hope that helps.')).toEqual({ a: [1, 2] })
  })

  it('throws on text with no JSON', () => {
    expect(() => extractJson('no json here')).toThrow('not valid JSON')
  })
})

describe('generateValidated', () => {
  it('returns validated data on the first good reply', async () => {
    const { provider, requests } = scripted(['{"n": 5}'])
    const result = await generateValidated(provider, { system: 's', user: 'u', schema: needsNumber })
    expect(result).toEqual({ n: 5 })
    expect(requests).toHaveLength(1)
  })

  it('retries once and tells the model what was wrong', async () => {
    const { provider, requests } = scripted(['{"n": "five"}', '{"n": 5}'])
    const result = await generateValidated(provider, { system: 's', user: 'original', schema: needsNumber })
    expect(result).toEqual({ n: 5 })
    expect(requests).toHaveLength(2)
    expect(requests[1].user).toContain('original')
    expect(requests[1].user).toContain('n must be a number')
  })

  it('retries when the reply is not JSON at all', async () => {
    const { provider } = scripted(['sorry, I cannot', '{"n": 1}'])
    expect(await generateValidated(provider, { system: 's', user: 'u', schema: needsNumber })).toEqual({ n: 1 })
  })

  it('throws after the retries are used up, never returning bad data', async () => {
    const { provider, requests } = scripted(['{"n": "x"}'])
    await expect(generateValidated(provider, { system: 's', user: 'u', schema: needsNumber, retries: 2 })).rejects.toThrow(
      'after 3 attempt(s)',
    )
    expect(requests).toHaveLength(3)
  })

  it('does not swallow provider errors', async () => {
    const provider: LlmProvider = {
      name: 'broken',
      async generate() {
        throw new Error('network down')
      },
    }
    await expect(generateValidated(provider, { system: 's', user: 'u', schema: needsNumber })).rejects.toThrow('network down')
  })
})
