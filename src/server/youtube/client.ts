import { z } from 'zod'
import { parseIsoDuration } from './parse'

/**
 * YouTube Data API v3 client. Metadata only: playback always goes through the official IFrame player.
 * Quota (default 10,000 units/day): playlists.list, playlistItems.list and videos.list cost 1 unit per call;
 * search.list costs 100, so searchPlaylists results are cached for a week and a curated seed list is preferred.
 */

const API = 'https://www.googleapis.com/youtube/v3'

export interface Cache {
  get(key: string): Promise<string | null>
  set(key: string, value: string, ttlSec: number): Promise<void>
}

/** Simple in-process cache for development and tests. Use Redis (Upstash) in production. */
export class MemoryCache implements Cache {
  private store = new Map<string, { value: string; expires: number }>()
  async get(key: string): Promise<string | null> {
    const hit = this.store.get(key)
    if (!hit || hit.expires < Date.now()) return null
    return hit.value
  }
  async set(key: string, value: string, ttlSec: number): Promise<void> {
    this.store.set(key, { value, expires: Date.now() + ttlSec * 1000 })
  }
}

export class YouTubeApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'YouTubeApiError'
  }
}

export interface PlaylistVideo {
  id: string
  title: string
  description: string
  durationSec: number
  position: number
  publishedAt: string | null
  channelTitle: string
  viewCount?: number
  likeCount?: number
}

export interface PlaylistData {
  id: string
  title: string
  channelTitle: string
  description: string
  videos: PlaylistVideo[]
  totalSec: number
  /** Entries left out: deleted, private, unavailable, not yet live, or listed twice. */
  skipped: number
  fetchedAt: string
}

/** The playlist has more videos than allowed; only its details were fetched (1 quota unit). */
export class PlaylistTooLargeError extends Error {
  constructor(
    readonly videoCount: number,
    readonly limit: number,
  ) {
    super(`Playlist has ${videoCount} videos (limit ${limit})`)
    this.name = 'PlaylistTooLargeError'
  }
}

export interface FetchPlaylistOptions extends ClientOptions {
  /** Refuse playlists with more entries than this, before paging through them. */
  maxVideos?: number
  /**
   * Called once, just before the first YouTube API call, and only if the playlist is not in
   * the cache. Used to count the call against the usage caps; if it throws, nothing is fetched.
   */
  beforeApiCall?: () => Promise<unknown>
}

export interface PlaylistSearchResult {
  id: string
  title: string
  channelTitle: string
  description: string
}

export interface ClientOptions {
  apiKey: string
  cache?: Cache
  fetchFn?: typeof fetch
}

const playlistsSchema = z.object({
  items: z.array(
    z.object({
      snippet: z.object({
        title: z.string(),
        channelTitle: z.string().default(''),
        description: z.string().default(''),
      }),
      contentDetails: z.object({ itemCount: z.number().int().nonnegative() }).optional(),
    }),
  ),
})

const playlistItemsSchema = z.object({
  nextPageToken: z.string().optional(),
  items: z.array(
    z.object({
      snippet: z.object({ position: z.number() }),
      contentDetails: z.object({ videoId: z.string() }),
    }),
  ),
})

const videosSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      snippet: z.object({
        title: z.string(),
        description: z.string().default(''),
        channelTitle: z.string().default(''),
        publishedAt: z.string().optional(),
      }),
      contentDetails: z.object({ duration: z.string() }),
      statistics: z.object({ viewCount: z.string().optional(), likeCount: z.string().optional() }).optional(),
    }),
  ),
})

const searchSchema = z.object({
  items: z.array(
    z.object({
      id: z.object({ playlistId: z.string() }),
      snippet: z.object({
        title: z.string(),
        channelTitle: z.string().default(''),
        description: z.string().default(''),
      }),
    }),
  ),
})

async function getJson<T>(
  options: ClientOptions,
  path: string,
  params: Record<string, string>,
  schema: { parse(value: unknown): T },
): Promise<T> {
  const query = new URLSearchParams(params)
  const doFetch = options.fetchFn ?? fetch
  // The key goes in a header, never in the URL, so it cannot leak into logs or error messages.
  const response = await doFetch(`${API}/${path}?${query.toString()}`, {
    headers: { 'x-goog-api-key': options.apiKey },
  })
  if (!response.ok) {
    throw new YouTubeApiError(`YouTube API request to ${path} failed (status ${response.status})`, response.status)
  }
  return schema.parse(await response.json())
}

async function cached<T>(
  cache: Cache | undefined,
  key: string,
  ttlSec: number,
  load: () => Promise<T>,
): Promise<T> {
  if (cache) {
    const hit = await cache.get(key)
    if (hit !== null) return JSON.parse(hit) as T
  }
  const value = await load()
  if (cache) await cache.set(key, JSON.stringify(value), ttlSec)
  return value
}

const DAY = 86_400

/**
 * Fetch a playlist with every playable video's duration. Private, deleted, zero-length and
 * repeated videos are left out and counted in `skipped`. Quota: 1 unit for the details, then
 * 2 units per 50 entries (playlistItems.list and videos.list).
 */
export function fetchPlaylist(playlistId: string, options: FetchPlaylistOptions): Promise<PlaylistData> {
  return cached(options.cache, `yt:playlist:v2:${playlistId}`, DAY, async () => {
    if (options.beforeApiCall) await options.beforeApiCall()
    const meta = await getJson(options, 'playlists', { part: 'snippet,contentDetails', id: playlistId }, playlistsSchema)
    if (meta.items.length === 0) throw new YouTubeApiError('Playlist not found or not public', 404)
    const listed = meta.items[0].contentDetails?.itemCount
    if (options.maxVideos !== undefined && listed !== undefined && listed > options.maxVideos) {
      throw new PlaylistTooLargeError(listed, options.maxVideos)
    }

    const entries: { videoId: string; position: number }[] = []
    let pageToken: string | undefined
    do {
      const page = await getJson(
        options,
        'playlistItems',
        {
          part: 'snippet,contentDetails',
          playlistId,
          maxResults: '50',
          ...(pageToken ? { pageToken } : {}),
        },
        playlistItemsSchema,
      )
      for (const item of page.items) {
        entries.push({ videoId: item.contentDetails.videoId, position: item.snippet.position })
      }
      pageToken = page.nextPageToken
      // In case the listed count was missing or out of date.
      if (options.maxVideos !== undefined && entries.length > options.maxVideos) {
        throw new PlaylistTooLargeError(listed ?? entries.length, options.maxVideos)
      }
    } while (pageToken)

    const details = new Map<string, z.infer<typeof videosSchema>['items'][number]>()
    for (let i = 0; i < entries.length; i += 50) {
      const ids = entries.slice(i, i + 50).map((e) => e.videoId)
      const batch = await getJson(
        options,
        'videos',
        { part: 'snippet,contentDetails,statistics', id: ids.join(',') },
        videosSchema,
      )
      for (const item of batch.items) details.set(item.id, item)
    }

    const videos: PlaylistVideo[] = []
    const added = new Set<string>()
    for (const entry of entries.sort((a, b) => a.position - b.position)) {
      const item = details.get(entry.videoId)
      if (!item) continue // private or deleted
      if (added.has(item.id)) continue // the same video listed twice
      const durationSec = parseIsoDuration(item.contentDetails.duration)
      if (durationSec <= 0) continue // live or premiere that has not happened
      added.add(item.id)
      videos.push({
        id: item.id,
        title: item.snippet.title,
        description: item.snippet.description,
        durationSec,
        position: videos.length,
        publishedAt: item.snippet.publishedAt ?? null,
        channelTitle: item.snippet.channelTitle,
        viewCount: item.statistics?.viewCount ? Number(item.statistics.viewCount) : undefined,
        likeCount: item.statistics?.likeCount ? Number(item.statistics.likeCount) : undefined,
      })
    }

    const snippet = meta.items[0].snippet
    return {
      id: playlistId,
      title: snippet.title,
      channelTitle: snippet.channelTitle,
      description: snippet.description,
      videos,
      totalSec: videos.reduce((sum, v) => sum + v.durationSec, 0),
      skipped: entries.length - videos.length,
      fetchedAt: new Date().toISOString(),
    }
  })
}

/** Search for playlists. Costs 100 quota units, so results are cached for 7 days. */
export function searchPlaylists(
  query: string,
  options: ClientOptions,
  maxResults = 8,
): Promise<PlaylistSearchResult[]> {
  const key = `yt:search:v1:${query.trim().toLowerCase()}:${maxResults}`
  return cached(options.cache, key, 7 * DAY, async () => {
    const data = await getJson(
      options,
      'search',
      { part: 'snippet', type: 'playlist', q: query, maxResults: String(maxResults) },
      searchSchema,
    )
    return data.items.map((item: z.infer<typeof searchSchema>['items'][number]) => ({
      id: item.id.playlistId,
      title: item.snippet.title,
      channelTitle: item.snippet.channelTitle,
      description: item.snippet.description,
    }))
  })
}
