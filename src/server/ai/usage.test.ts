import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGeminiProvider } from './gemini'
import { withFailureLog } from './log'
import { AiProviderError, classifyAiFailure, type LlmProvider } from './types'
import { AiCapError, withUsageCaps, type UsageCounter, type UsageKind } from './usage'

/** A counter like consume_usage: refuses past `limit` calls, and records refunds. */
function fakeCounter(limit = Infinity) {
  const counted: { id: number; kind: UsageKind; refunded: boolean }[] = []
  const counter: UsageCounter = {
    async consume(kind) {
      if (counted.filter((c) => c.kind === kind && !c.refunded).length >= limit) throw new AiCapError('AI001')
      counted.push({ id: counted.length + 1, kind, refunded: false })
      return counted.length
    },
    async refundAiCall(id) {
      const row = counted.find((c) => c.id === id)
      if (row) row.refunded = true
    },
  }
  return { counter, counted, live: () => counted.filter((c) => !c.refunded).length }
}

const replying: LlmProvider = { name: 'fake', generate: async () => 'reply' }

describe('withUsageCaps', () => {
  afterEach(() => vi.restoreAllMocks())

  it('counts every call before it is made, and stops at the cap without calling the provider', async () => {
    const { counter, live } = fakeCounter(2)
    const generate = vi.fn(async () => 'reply')
    const capped = withUsageCaps({ name: 'fake', generate }, counter)
    await capped.generate({ system: 's', user: 'u' })
    await capped.generate({ system: 's', user: 'u' })
    await expect(capped.generate({ system: 's', user: 'u' })).rejects.toBeInstanceOf(AiCapError)
    expect(generate).toHaveBeenCalledTimes(2)
    expect(live()).toBe(2)
  })

  it('keeps counting failed calls other than 402 (a busy provider still costs a call)', async () => {
    const { counter, live } = fakeCounter()
    const busy: LlmProvider = { name: 'fake', generate: async () => { throw new AiProviderError('busy', 429) } }
    await expect(withUsageCaps(busy, counter).generate({ system: 's', user: 'u' })).rejects.toMatchObject({ category: 'busy' })
    expect(live()).toBe(1)
  })

  it('HTTP 402 with a fake Gemini: classified as balance, refunded, logged by category only', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { counter, counted, live } = fakeCounter()
    const fetchFn = vi.fn(async () =>
      new Response(JSON.stringify({ error: { message: 'secret detail about billing', status: 'FAILED_PRECONDITION' } }), { status: 402 }),
    )
    const gemini = withFailureLog(createGeminiProvider({ apiKey: 'test-key', model: 'm', fetchFn }))
    const error = await withUsageCaps(gemini, counter).generate({ system: 'prompt text', user: 'student input' }).catch((e) => e)
    expect(error).toBeInstanceOf(AiProviderError)
    expect(error.category).toBe('balance')
    expect(counted).toHaveLength(1)
    expect(live()).toBe(0)
    const logged = JSON.stringify(warn.mock.calls)
    expect(logged).toContain('"category":"balance"')
    for (const secret of ['secret detail', 'prompt text', 'student input', 'test-key']) expect(logged).not.toContain(secret)
  })

  it('still reports the 402 if the refund itself fails', async () => {
    const counter: UsageCounter = { consume: async () => 1, refundAiCall: async () => { throw new Error('db down') } }
    const broke: LlmProvider = { name: 'fake', generate: async () => { throw new AiProviderError('x', 402) } }
    await expect(withUsageCaps(broke, counter).generate({ system: 's', user: 'u' })).rejects.toMatchObject({ category: 'balance' })
  })

  it('maps 402 to balance', () => {
    expect(classifyAiFailure(402)).toBe('balance')
  })

  it('passes replies through unchanged', async () => {
    await expect(withUsageCaps(replying, fakeCounter().counter).generate({ system: 's', user: 'u' })).resolves.toBe('reply')
  })
})
