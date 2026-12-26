const DURATION_RE = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/

/** Parse a YouTube ISO 8601 duration such as "PT1H2M3S" into seconds. */
export function parseIsoDuration(value: string): number {
  const match = DURATION_RE.exec(value.trim())
  if (!match) throw new Error(`Invalid ISO 8601 duration: ${value}`)
  const [, days, hours, minutes, seconds] = match
  return Number(days ?? 0) * 86_400 + Number(hours ?? 0) * 3_600 + Number(minutes ?? 0) * 60 + Number(seconds ?? 0)
}

/**
 * Playlist ids we accept: regular playlists (PL), a channel's uploads (UU) and YouTube Music
 * albums (OLAK5uy_). Strict on purpose: anything else is refused before YouTube is called.
 */
export const PLAYLIST_ID_RE = /^(?:PL[A-Za-z0-9_-]{16,40}|UU[A-Za-z0-9_-]{22}|OLAK5uy_[A-Za-z0-9_-]{33})$/

/** Longest text we try to read as a link. */
export const MAX_LINK_LENGTH = 500

const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'])

export type PlaylistLinkProblem = 'not_playlist' | 'mix' | 'liked' | 'watch_later'

export type PlaylistLink = { ok: true; id: string } | { ok: false; problem: PlaylistLinkProblem }

/** Lists YouTube makes for one viewer: they cannot be read with the API or shared as a course. */
function personalList(list: string): PlaylistLinkProblem | null {
  if (list.startsWith('RD')) return 'mix'
  if (list === 'LL' || list === 'LM') return 'liked'
  if (list === 'WL') return 'watch_later'
  return null
}

/**
 * Reads a pasted playlist link (or a bare playlist id) and returns only the playlist id.
 * The text is taken apart with the URL parser and never fetched. Only YouTube's own addresses
 * are accepted, over http or https, with no user name or password in them.
 */
export function parsePlaylistLink(input: string): PlaylistLink {
  const text = input.trim()
  if (text.length === 0 || text.length > MAX_LINK_LENGTH) return { ok: false, problem: 'not_playlist' }
  if (PLAYLIST_ID_RE.test(text)) return { ok: true, id: text }
  const personal = personalList(text)
  if (personal && /^[A-Za-z0-9_-]+$/.test(text)) return { ok: false, problem: personal }

  let url: URL
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`)
  } catch {
    return { ok: false, problem: 'not_playlist' }
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { ok: false, problem: 'not_playlist' }
  if (url.username || url.password || url.port) return { ok: false, problem: 'not_playlist' }
  if (!YOUTUBE_HOSTS.has(url.hostname.toLowerCase())) return { ok: false, problem: 'not_playlist' }

  const list = url.searchParams.get('list')
  if (!list) return { ok: false, problem: 'not_playlist' }
  const problem = personalList(list)
  if (problem) return { ok: false, problem }
  return PLAYLIST_ID_RE.test(list) ? { ok: true, id: list } : { ok: false, problem: 'not_playlist' }
}

/** Accepts a playlist URL or a bare playlist id and returns the id, or null if it is neither. */
export function extractPlaylistId(input: string): string | null {
  const link = parsePlaylistLink(input)
  return link.ok ? link.id : null
}
