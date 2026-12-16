import { MemoryCache, type Cache } from "./youtube/client";

export type { Cache };

const holder = globalThis as { __studyCache?: Cache };

/**
 * One cache per server process (kept across hot reloads in development).
 * In-memory only for now; swap in Upstash Redis before deployment (see docs/PROGRESS.md).
 */
export function getCache(): Cache {
  holder.__studyCache ??= new MemoryCache();
  return holder.__studyCache;
}
