import { describe, expect, it } from 'vitest'
import { extractPlaylistId, parseIsoDuration, parsePlaylistLink } from "./parse"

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

describe('parsePlaylistLink', () => {
  const id = 'PLblh5JKOoLUICTaGLRoHQDuF_7q2GfuJF'
  const ok = { ok: true, id }

  it('accepts every YouTube playlist link form', () => {
    for (const link of [
      `https://www.youtube.com/playlist?list=${id}`,
      `https://youtube.com/playlist?list=${id}`,
      `http://www.youtube.com/playlist?list=${id}`,
      `www.youtube.com/playlist?list=${id}`,
      `youtube.com/playlist?list=${id}&si=abc`,
      `https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=${id}&index=3`,
      `https://m.youtube.com/watch?v=dQw4w9WgXcQ&list=${id}`,
      `https://youtu.be/dQw4w9WgXcQ?list=${id}`,
      `https://music.youtube.com/playlist?list=${id}`,
      `  https://www.YouTube.com/playlist?list=${id}  `,
      id,
    ]) {
      expect(parsePlaylistLink(link), link).toEqual(ok)
    }
  })

  it('accepts uploads and YouTube Music album ids', () => {
    const uploads = 'UU' + 'a'.repeat(22)
    const album = 'OLAK5uy_' + 'b'.repeat(33)
    expect(parsePlaylistLink(`https://www.youtube.com/playlist?list=${uploads}`)).toEqual({ ok: true, id: uploads })
    expect(parsePlaylistLink(`https://music.youtube.com/playlist?list=${album}`)).toEqual({ ok: true, id: album })
  })

  it('names Mixes, Liked videos and Watch later', () => {
    expect(parsePlaylistLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ')).toEqual({ ok: false, problem: 'mix' })
    expect(parsePlaylistLink('https://www.youtube.com/watch?v=x&list=RDMMx&start_radio=1')).toEqual({ ok: false, problem: 'mix' })
    expect(parsePlaylistLink('https://www.youtube.com/playlist?list=LL')).toEqual({ ok: false, problem: 'liked' })
    expect(parsePlaylistLink('https://music.youtube.com/playlist?list=LM')).toEqual({ ok: false, problem: 'liked' })
    expect(parsePlaylistLink('https://www.youtube.com/playlist?list=WL')).toEqual({ ok: false, problem: 'watch_later' })
    expect(parsePlaylistLink('WL')).toEqual({ ok: false, problem: 'watch_later' })
  })

  it('refuses other sites, look-alikes and tricks', () => {
    for (const link of [
      `https://example.com/playlist?list=${id}`,
      `https://youtube.com.evil.example/playlist?list=${id}`,
      `https://evilyoutube.com/playlist?list=${id}`,
      `https://user:pass@www.youtube.com/playlist?list=${id}`,
      `https://www.youtube.com:8443/playlist?list=${id}`,
      `javascript:alert(1)//?list=${id}`,
      `ftp://www.youtube.com/playlist?list=${id}`,
      `data:text/html,?list=${id}`,
    ]) {
      expect(parsePlaylistLink(link), link).toEqual({ ok: false, problem: 'not_playlist' })
    }
  })

  it('refuses links without a valid list id, and junk', () => {
    for (const link of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/playlist?list=',
      'https://www.youtube.com/playlist?list=PLshort',
      `https://www.youtube.com/playlist?list=PL${'a'.repeat(41)}`,
      'https://www.youtube.com/playlist?list=PL<script>alert(1)</script>aaaaaaaa',
      'https://www.youtube.com/playlist?list=FLabcdefghijklmnopqrstuv',
      'hello world',
      '',
      '   ',
      'x'.repeat(501),
      `https://www.youtube.com/playlist?list=${id}&x=${'y'.repeat(500)}`,
    ]) {
      expect(parsePlaylistLink(link)).toEqual({ ok: false, problem: 'not_playlist' })
    }
  })
})
