import { describe, expect, it } from 'vitest'
import { AiCapError, MemoryUsageLimiter, withDailyCap } from './usage'
import type { LlmProvider } from './types'

describe('MemoryUsageLimiter', () => {
  it('allows up to the limit, then refuses without counting the refusal', async () => {
    const limiter = new MemoryUsageLimiter(() => Date.parse('2026-12-07T10:00:00Z'))
    expect(await limiter.consume('a', 2)).toEqual({ allowed: true, remaining: 1 })
    expect(await limiter.consume('a', 2)).toEqual({ allowed: true, remaining: 0 })
    expect(await limiter.consume('a', 2)).toEqual({ allowed: false, remaining: 0 })
  })

  it('counts each key separately', async () => {
    const limiter = new MemoryUsageLimiter(() => Date.parse('2026-12-07T10:00:00Z'))
    await limiter.consume('a', 1)
    expect((await limiter.consume('b', 1)).allowed).toBe(true)
  })

  it('starts again on the next UTC day', async () => {
    let now = Date.parse('2026-12-07T23:59:00Z')
    const limiter = new MemoryUsageLimiter(() => now)
    await limiter.consume('a', 1)
    expect((await limiter.consume('a', 1)).allowed).toBe(false)
    now = Date.parse('2026-12-08T00:01:00Z')
    expect((await limiter.consume('a', 1)).allowed).toBe(true)
  })
})

describe('withDailyCap', () => {
  const provider: LlmProvider = { name: 'fake', generate: async () => 'reply' }

  it('passes calls through until the cap, then throws AiCapError', async () => {
    const limiter = new MemoryUsageLimiter(() => Date.parse('2026-12-07T10:00:00Z'))
    const capped = withDailyCap(provider, limiter, 'user-1', 2)
    expect(capped.name).toBe('fake')
    expect(await capped.generate({ system: 's', user: 'u' })).toBe('reply')
    expect(await capped.generate({ system: 's', user: 'u' })).toBe('reply')
    await expect(capped.generate({ system: 's', user: 'u' })).rejects.toBeInstanceOf(AiCapError)
  })

  it('does not share one student’s cap with another', async () => {
    const limiter = new MemoryUsageLimiter(() => Date.parse('2026-12-07T10:00:00Z'))
    await withDailyCap(provider, limiter, 'user-1', 1).generate({ system: 's', user: 'u' })
    await expect(withDailyCap(provider, limiter, 'user-2', 1).generate({ system: 's', user: 'u' })).resolves.toBe('reply')
  })
})
