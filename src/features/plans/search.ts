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

/**
 * Subjects that name an exam or a school or university course. Whole words only; "AP" only in
 * capitals, so ordinary words are not caught.
 */
const EXAM_WORDS =
  /\b(?:jee|neet|upsc|gate|cat|cuet|sat|act|gre|gmat|ielts|toefl|gcse|a[- ]levels?|board exams?|class (?:9|10|11|12)|semester|exams?)\b/i;
const AP_WORD = /\bAP\b/;

/** Whether the subject names an exam (see EXAM_WORDS). */
export function isExamSubject(subject: string): boolean {
  const text = tidy(subject);
  return EXAM_WORDS.test(text) || AP_WORD.test(text);
}

/**
 * What is sent to YouTube. Exam subjects ask for "complete lectures", which finds exam-prep
 * lecture series; others ask for a "full course". Worked out from the subject alone, so the
 * cache key (subjectKey) still means exactly one query.
 */
export function subjectQuery(subject: string): string {
  return `${tidy(subject)} ${isExamSubject(subject) ? "complete lectures" : "full course"}`;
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
