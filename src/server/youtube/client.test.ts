import { describe, expect, it } from 'vitest'
import { fetchPlaylist, searchPlaylists } from './client'

const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200 })

describe('YouTube client', () => {
  it('sends the key in a header, never in the URL', async () => {
    const calls: { url: string; headers: Headers }[] = []
    const fetchFn = (async (url: string, init?: RequestInit) => {
      calls.push({ url, headers: new Headers(init?.headers) })
      return json({ items: [] })
    }) as typeof fetch

    await searchPlaylists('algebra', { apiKey: 'test-key-123', fetchFn })

    expect(calls).toHaveLength(1)
    expect(calls[0].url).not.toContain('test-key-123')
    expect(calls[0].headers.get('x-goog-api-key')).toBe('test-key-123')
  })

  it('keeps only the first occurrence of a video repeated in a playlist', async () => {
    const entry = (videoId: string, position: number) => ({
      snippet: { position },
      contentDetails: { videoId },
    })
    const video = (id: string) => ({ id, snippet: { title: id }, contentDetails: { duration: 'PT10M' } })
    const fetchFn = (async (url: string) => {
      if (url.includes('/playlists?')) return json({ items: [{ snippet: { title: 'Course' } }] })
      if (url.includes('/playlistItems?')) return json({ items: [entry('a', 0), entry('b', 1), entry('a', 2)] })
      return json({ items: [video('a'), video('b')] })
    }) as typeof fetch

    const playlist = await fetchPlaylist('PL1234567890', { apiKey: 'k', fetchFn })

    expect(playlist.videos.map((v) => [v.id, v.position])).toEqual([
      ['a', 0],
      ['b', 1],
    ])
    expect(playlist.totalSec).toBe(1200)
  })
})
