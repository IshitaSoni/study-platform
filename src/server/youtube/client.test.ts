import { describe, expect, it } from 'vitest'
import { MemoryCache, PlaylistTooLargeError, YouTubeApiError, fetchPlaylist, searchPlaylists } from './client'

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

  describe('fetchPlaylist for a pasted link', () => {
    const ID = 'PLblh5JKOoLUICTaGLRoHQDuF_7q2GfuJF'
    const PASTED = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=' + ID + '&si=tracking'
    const entry = (videoId: string, position: number) => ({ snippet: { position }, contentDetails: { videoId } })
    const video = (id: string, duration = 'PT10M') => ({ id, snippet: { title: id }, contentDetails: { duration } })

    /** A fake YouTube: `count` entries in pages of 50; ids listed in `missing` are private or deleted. */
    function fakeYouTube(count: number, opts: { listed?: number; missing?: Set<string>; live?: Set<string> } = {}) {
      const urls: string[] = []
      const ids = Array.from({ length: count }, (_, i) => `v${i}`)
      const fetchFn = (async (url: string) => {
        urls.push(url)
        const params = new URL(url).searchParams
        if (url.includes('/playlists?')) {
          return json({ items: [{ snippet: { title: 'Course', channelTitle: 'Chan' }, contentDetails: { itemCount: opts.listed ?? count } }] })
        }
        if (url.includes('/playlistItems?')) {
          const start = Number(params.get('pageToken') ?? 0)
          const page = ids.slice(start, start + 50)
          return json({
            items: page.map((id, i) => entry(id, start + i)),
            ...(start + 50 < ids.length ? { nextPageToken: String(start + 50) } : {}),
          })
        }
        const wanted = (params.get('id') ?? '').split(',')
        return json({
          items: wanted.filter((id) => !opts.missing?.has(id)).map((id) => video(id, opts.live?.has(id) ? 'P0D' : 'PT10M')),
        })
      }) as typeof fetch
      return { fetchFn, urls }
    }

    it('counts skipped videos: deleted, private, not yet live', async () => {
      const yt = fakeYouTube(5, { missing: new Set(['v1', 'v3']), live: new Set(['v4']) })
      const playlist = await fetchPlaylist(ID, { apiKey: 'k', fetchFn: yt.fetchFn, maxVideos: 300 })
      expect(playlist.videos.map((v) => v.id)).toEqual(['v0', 'v2'])
      expect(playlist.skipped).toBe(3)
      expect(playlist.channelTitle).toBe('Chan')
    })

    it('uses 3 calls for 40 videos and 13 for 300', async () => {
      const small = fakeYouTube(40)
      await fetchPlaylist(ID, { apiKey: 'k', fetchFn: small.fetchFn, maxVideos: 300 })
      expect(small.urls).toHaveLength(3)
      const full = fakeYouTube(300)
      const playlist = await fetchPlaylist(ID, { apiKey: 'k', fetchFn: full.fetchFn, maxVideos: 300 })
      expect(playlist.videos).toHaveLength(300)
      expect(full.urls).toHaveLength(13)
    })

    it('refuses 301 videos after one call, saying how many there are', async () => {
      const yt = fakeYouTube(301)
      const error = await fetchPlaylist(ID, { apiKey: 'k', fetchFn: yt.fetchFn, maxVideos: 300 }).catch((e) => e)
      expect(error).toBeInstanceOf(PlaylistTooLargeError)
      expect(error.videoCount).toBe(301)
      expect(error.limit).toBe(300)
      expect(yt.urls).toHaveLength(1)
    })

    it('still refuses when the listed count is wrong', async () => {
      const yt = fakeYouTube(320, { listed: 10 })
      const error = await fetchPlaylist(ID, { apiKey: 'k', fetchFn: yt.fetchFn, maxVideos: 300 }).catch((e) => e)
      expect(error).toBeInstanceOf(PlaylistTooLargeError)
    })

    it('reports a private or missing playlist as not found', async () => {
      const urls: string[] = []
      const fetchFn = (async (url: string) => {
        urls.push(url)
        return json({ items: [] })
      }) as typeof fetch
      const error = await fetchPlaylist(ID, { apiKey: 'k', fetchFn }).catch((e) => e)
      expect(error).toBeInstanceOf(YouTubeApiError)
      expect(error.status).toBe(404)
      expect(urls).toHaveLength(1)
    })

    it('only ever calls the YouTube API with the id, never the pasted address', async () => {
      const yt = fakeYouTube(60)
      await fetchPlaylist(ID, { apiKey: 'secret-key', fetchFn: yt.fetchFn, maxVideos: 300 })
      for (const url of yt.urls) {
        expect(url.startsWith('https://www.googleapis.com/youtube/v3/')).toBe(true)
        expect(url).not.toContain('secret-key')
        expect(url).not.toContain('youtube.com/watch')
        expect(url).not.toContain(encodeURIComponent(PASTED))
        expect(url).not.toContain('tracking')
      }
    })

    it('counts before the first call, and not at all when cached', async () => {
      const yt = fakeYouTube(10)
      const cache = new MemoryCache()
      const order: string[] = []
      const counted = () => {
        order.push(`count@${yt.urls.length}`)
        return Promise.resolve()
      }
      await fetchPlaylist(ID, { apiKey: 'k', fetchFn: yt.fetchFn, cache, beforeApiCall: counted })
      await fetchPlaylist(ID, { apiKey: 'k', fetchFn: yt.fetchFn, cache, beforeApiCall: counted })
      expect(order).toEqual(['count@0'])
    })

    it('makes no call when counting is refused', async () => {
      const yt = fakeYouTube(10)
      const refused = () => Promise.reject(new Error('cap'))
      await expect(fetchPlaylist(ID, { apiKey: 'k', fetchFn: yt.fetchFn, beforeApiCall: refused })).rejects.toThrow('cap')
      expect(yt.urls).toHaveLength(0)
    })

    it('never puts the key or a URL in its error message', async () => {
      const fetchFn = (async () => new Response('nope', { status: 403 })) as typeof fetch
      const error = await fetchPlaylist(ID, { apiKey: 'secret-key', fetchFn }).catch((e) => e)
      expect(String(error.message)).not.toContain('secret-key')
      expect(String(error.message)).not.toContain('http')
    })
  })
})
