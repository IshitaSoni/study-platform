const DURATION_RE = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/

/** Parse a YouTube ISO 8601 duration such as "PT1H2M3S" into seconds. */
export function parseIsoDuration(value: string): number {
  const match = DURATION_RE.exec(value.trim())
  if (!match) throw new Error(`Invalid ISO 8601 duration: ${value}`)
  const [, days, hours, minutes, seconds] = match
  return Number(days ?? 0) * 86_400 + Number(hours ?? 0) * 3_600 + Number(minutes ?? 0) * 60 + Number(seconds ?? 0)
}

const PLAYLIST_ID_RE = /^(PL|UU|OL|FL|LL)[A-Za-z0-9_-]{10,}$/

/** Accepts a playlist URL or a bare playlist id and returns the id, or null if it is neither. */
export function extractPlaylistId(input: string): string | null {
  const text = input.trim()
  if (PLAYLIST_ID_RE.test(text)) return text
  try {
    const url = new URL(text)
    const host = url.hostname.replace(/^www\.|^m\./, '')
    if (host !== 'youtube.com' && host !== 'youtu.be' && host !== 'music.youtube.com') return null
    const list = url.searchParams.get('list')
    return list && PLAYLIST_ID_RE.test(list) ? list : null
  } catch {
    return null
  }
}
