import { describe, expect, it } from 'vitest'
import { extractPlaylistId, parseIsoDuration } from './parse'

describe('parseIsoDuration', () => {
  it('parses hours, minutes and seconds', () => {
    expect(parseIsoDuration('PT1H2M3S')).toBe(3723)
    expect(parseIsoDuration('PT45S')).toBe(45)
    expect(parseIsoDuration('PT10M')).toBe(600)
    expect(parseIsoDuration('PT2H')).toBe(7200)
  })

  it('parses days and zero-length values', () => {
    expect(parseIsoDuration('P1DT2H')).toBe(93_600)
    expect(parseIsoDuration('P0D')).toBe(0)
  })

  it('rejects garbage', () => {
    expect(() => parseIsoDuration('12:30')).toThrow('Invalid ISO 8601 duration')
    expect(() => parseIsoDuration('')).toThrow('Invalid ISO 8601 duration')
  })
})

describe('extractPlaylistId', () => {
  const id = 'PLblh5JKOoLUICTaGLRoHQDuF_7q2GfuJF'

  it('accepts a bare playlist id', () => {
    expect(extractPlaylistId(id)).toBe(id)
    expect(extractPlaylistId(`  ${id}  `)).toBe(id)
  })

  it('reads the list parameter from playlist and watch URLs', () => {
    expect(extractPlaylistId(`https://www.youtube.com/playlist?list=${id}`)).toBe(id)
    expect(extractPlaylistId(`https://www.youtube.com/watch?v=abc123&list=${id}&index=2`)).toBe(id)
    expect(extractPlaylistId(`https://m.youtube.com/playlist?list=${id}`)).toBe(id)
    expect(extractPlaylistId(`https://youtu.be/abc123?list=${id}`)).toBe(id)
  })

  it('returns null for other sites, missing ids and nonsense', () => {
    expect(extractPlaylistId(`https://example.com/playlist?list=${id}`)).toBe(null)
    expect(extractPlaylistId('https://www.youtube.com/watch?v=abc123')).toBe(null)
    expect(extractPlaylistId('hello world')).toBe(null)
    expect(extractPlaylistId('')).toBe(null)
  })
})
