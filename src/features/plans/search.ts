import type { PlaylistSearchResult } from "@/server/youtube/client";

/**
 * Playlist search by subject only. Level and duration are not part of the search: level is
 * judged in the single ranking call (levelFit, weighted in playlistScore) and duration in
 * code, so every student who types the same subject shares one search.list call.
 */

/** How many playlists one search asks for. Any number up to 50 costs the same 100 units. */
export const SEARCH_RESULTS = 15;

/** Trimmed, with runs of whitespace collapsed to one space. */
function tidy(subject: string): string {
  return subject.trim().replace(/\s+/g, " ");
}

/** The cache key: the subject lowercased, trimmed and with spaces collapsed. */
export function subjectKey(subject: string): string {
  return `v2:${tidy(subject).toLowerCase()}`;
}

/** What is sent to YouTube. */
export function subjectQuery(subject: string): string {
  return `${tidy(subject)} full course`;
}

export interface SearchDeps {
  cache: {
    get(key: string): Promise<PlaylistSearchResult[] | null>;
    set(key: string, results: PlaylistSearchResult[]): Promise<void>;
  };
  /** Counts one real YouTube search against the caps; throws if a cap is reached. */
  countSearch(): Promise<unknown>;
  /** The real search.list call. */
  search(query: string, maxResults: number): Promise<PlaylistSearchResult[]>;
}

/** A cached search costs nothing; a miss is counted, searched and saved. */
export async function searchBySubject(subject: string, deps: SearchDeps): Promise<PlaylistSearchResult[]> {
  const key = subjectKey(subject);
  const hit = await deps.cache.get(key);
  if (hit) return hit;
  await deps.countSearch();
  const results = await deps.search(subjectQuery(subject), SEARCH_RESULTS);
  await deps.cache.set(key, results);
  return results;
}
