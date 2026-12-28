import { z } from "zod";
import { generateValidated, type LlmProvider } from "@/server/ai";
import { rankPlaylistsPrompt } from "@/server/ai/prompts";
import { rankSchema } from "@/server/ai/schemas";
import { PlaylistTooLargeError, type Cache, type PlaylistData, type PlaylistSearchResult } from "@/server/youtube/client";
import type { PlanInput } from "./input";
import { playlistScore } from "./rank";
import { daysNeededFor } from "./scheduler";

const MAX_CANDIDATES = 8;
const MAX_RESULTS = 5;
const CACHE_TTL_SEC = 86_400;

export const suggestionSchema = z.object({
  playlistId: z.string(),
  title: z.string(),
  channelTitle: z.string(),
  videoCount: z.number(),
  totalSec: z.number(),
  /** 0-100, from the scoring code. */
  score: z.number(),
  /** One short sentence from the model, shown as plain text. */
  reason: z.string(),
  levelFit: z.enum(["too_basic", "good", "too_advanced"]),
  /** Whether the whole playlist fits the student's time budget. */
  fitsTime: z.boolean(),
});

export type Suggestion = z.infer<typeof suggestionSchema>;

export interface SuggestDeps {
  /** Playlist search by subject only (see search.ts; shared cache in the database). */
  search(subject: string): Promise<PlaylistSearchResult[]>;
  /** Full playlist with durations and statistics (cached by the client). */
  loadPlaylist(playlistId: string): Promise<PlaylistData>;
  provider: LlmProvider;
  cache?: Cache;
}

function cacheKey(input: PlanInput): string {
  const { subject, level, durationDays, dailyMinutes } = input;
  return `plans:suggest:v1:${subject.toLowerCase()}|${level}|${durationDays}|${dailyMinutes}`;
}

/** Likes per view, and average views per video, over the videos that report them. */
function qualitySignals(playlist: PlaylistData): { likeRatio?: number; viewCount?: number } {
  let likes = 0;
  let viewsWithLikes = 0;
  let views = 0;
  let viewed = 0;
  for (const video of playlist.videos) {
    if (video.viewCount && video.viewCount > 0) {
      views += video.viewCount;
      viewed += 1;
      if (video.likeCount !== undefined) {
        likes += video.likeCount;
        viewsWithLikes += video.viewCount;
      }
    }
  }
  return {
    likeRatio: viewsWithLikes > 0 ? likes / viewsWithLikes : undefined,
    viewCount: viewed > 0 ? views / viewed : undefined,
  };
}

/**
 * Search, load, rank. YouTube supplies facts; the model only judges relevance and level fit;
 * the score and the order come from rank.ts. Playlists the model did not rank are left out.
 */
export async function suggestPlaylists(
  deps: SuggestDeps,
  input: PlanInput,
  maxResults: number = MAX_RESULTS,
): Promise<Suggestion[]> {
  const key = cacheKey(input);
  if (deps.cache) {
    const hit = await deps.cache.get(key);
    if (hit !== null) {
      try {
        const cached = z.array(suggestionSchema).safeParse(JSON.parse(hit));
        if (cached.success) return cached.data;
      } catch {
        // a damaged entry counts as a miss
      }
    }
  }

  const found = await deps.search(input.subject);
  const ids = [...new Set(found.map((item) => item.id))].slice(0, MAX_CANDIDATES);
  if (ids.length === 0) return [];

  const loaded = await Promise.allSettled(ids.map((id) => deps.loadPlaylist(id)));
  const playlists = loaded.flatMap((result) =>
    result.status === "fulfilled" && result.value.videos.length > 0 ? [result.value] : [],
  );
  if (playlists.length === 0) {
    // A playlist over the video limit is just left out; other failures (quota) are reported.
    const failure = loaded.find((result) => result.status === "rejected" && !(result.reason instanceof PlaylistTooLargeError));
    if (failure && failure.status === "rejected") throw failure.reason; // for example a quota error
    return [];
  }

  const ranking = await generateValidated(deps.provider, {
    ...rankPlaylistsPrompt({
      subject: input.subject,
      level: input.level,
      durationDays: input.durationDays,
      dailyMinutes: input.dailyMinutes,
      playlists: playlists.map((p) => ({
        id: p.id,
        title: p.title,
        channelTitle: p.channelTitle,
        description: p.description.slice(0, 500),
        totalMinutes: Math.round(p.totalSec / 60),
        videoCount: p.videos.length,
      })),
    }),
    schema: rankSchema,
  });

  const judged = new Map(ranking.ranked.map((entry) => [entry.playlistId, entry]));

  const suggestions: Suggestion[] = [];
  for (const playlist of playlists) {
    const verdict = judged.get(playlist.id);
    if (!verdict) continue;
    // The planner's own count of days, so "Fits your time" agrees with the plan preview.
    const daysNeeded = daysNeededFor(
      playlist.videos.map((v) => v.durationSec),
      input.dailyMinutes,
    );
    suggestions.push({
      playlistId: playlist.id,
      title: playlist.title,
      channelTitle: playlist.channelTitle,
      videoCount: playlist.videos.length,
      totalSec: playlist.totalSec,
      score: playlistScore({
        relevance: verdict.relevance,
        levelFit: verdict.levelFit,
        daysNeeded,
        durationDays: input.durationDays,
        ...qualitySignals(playlist),
      }),
      reason: verdict.reason,
      levelFit: verdict.levelFit,
      fitsTime: daysNeeded <= input.durationDays,
    });
  }

  const top = suggestions.sort((a, b) => b.score - a.score).slice(0, maxResults);
  if (deps.cache && top.length > 0) await deps.cache.set(key, JSON.stringify(top), CACHE_TTL_SEC);
  return top;
}
