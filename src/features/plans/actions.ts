"use server";

import { getProviderFromEnv, logAiFailure } from "@/server/ai";
import { SearchCapError, withUsageCaps } from "@/server/ai/usage";
import { getCache } from "@/server/cache";
import { getVerifiedUser } from "@/server/db/auth";
import { consumeUsage, dbUsageCounter, usageStatus } from "@/server/db/usage";
import { getCachedSearch, saveSearch } from "@/server/db/youtube-search-cache";
import { fetchPlaylist, searchPlaylists } from "@/server/youtube/client";
import { planInputSchema, type PlanInput } from "./input";
import { MAX_PLAYLIST_VIDEOS } from "./limits";
import type { ActivePlanRef } from "./start-gate";
import { SIGNED_OUT_MESSAGE, SetupError, planErrorMessage } from "./messages";
import { searchBySubject } from "./search";
import { startGateFor } from "./start-gate-server";
import { suggestPlaylists, type Suggestion } from "./suggest";

// Nothing in this file may log emails, tokens, API keys or session data.

export type SuggestState =
  | { status: "idle" }
  | { status: "error"; message: string; activePlan?: ActivePlanRef | null; pointToLink?: boolean }
  | { status: "ok"; input: PlanInput; suggestions: Suggestion[]; searchesLeft: number | null };

const showSetupDetail = process.env.NODE_ENV !== "production";

export async function suggestPlaylistsAction(
  _previous: SuggestState,
  formData: FormData,
): Promise<SuggestState> {
  // Verified with Supabase, never read from the cookie alone.
  const user = await getVerifiedUser();
  if (!user) return { status: "error", message: SIGNED_OUT_MESSAGE };

  // Before anything that costs YouTube quota or AI calls: free accounts get one active plan.
  try {
    const gate = await startGateFor(user.id);
    if (!gate.allowed) return { status: "error", message: gate.message, activePlan: gate.plan };
  } catch {
    return { status: "error", message: planErrorMessage(null) };
  }

  const parsed = planInputSchema.safeParse({
    subject: formData.get("subject"),
    durationDays: formData.get("durationDays"),
    dailyMinutes: formData.get("dailyMinutes"),
    level: formData.get("level"),
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0].message };

  try {
    // Every suggestion request counts (10 a day per student), cached search or not.
    await consumeUsage("plan_search");

    const youtubeKey = process.env.YOUTUBE_API_KEY;
    if (!youtubeKey) throw new SetupError("YOUTUBE_API_KEY is not set");

    let provider;
    try {
      provider = getProviderFromEnv();
    } catch (error) {
      // An AiConfigError names a missing setting only, never a value.
      logAiFailure(error, "suggest-playlists");
      throw error;
    }

    const cache = getCache();
    const suggestions = await suggestPlaylists(
      {
        search: (subject) =>
          searchBySubject(subject, {
            cache: { get: getCachedSearch, set: saveSearch },
            countSearch: () => consumeUsage("youtube_search"),
            search: (query, maxResults) => searchPlaylists(query, { apiKey: youtubeKey }, maxResults),
          }),
        // Playlists over the video limit cost one call and are left out of the suggestions.
        loadPlaylist: (id) => fetchPlaylist(id, { apiKey: youtubeKey, cache, maxVideos: MAX_PLAYLIST_VIDEOS }),
        provider: withUsageCaps(provider, dbUsageCounter),
        cache,
      },
      parsed.data,
    );
    // Only for "You have N searches left today"; never blocks the results.
    const searchesLeft = await usageStatus().then((s) => s.planSearchesLeft).catch(() => null);
    return { status: "ok", input: parsed.data, suggestions, searchesLeft };
  } catch (error) {
    // Out of searches, or search paused: the message points to pasting a link instead.
    const pointToLink = error instanceof SearchCapError;
    return { status: "error", message: planErrorMessage(error, showSetupDetail), pointToLink };
  }
}
