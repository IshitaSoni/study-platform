"use server";

import { getProviderFromEnv, logAiFailure } from "@/server/ai";
import { DAILY_CAPS, getUsageLimiter, withDailyCap } from "@/server/ai/usage";
import { getCache } from "@/server/cache";
import { getVerifiedUser } from "@/server/db/auth";
import { fetchPlaylist, searchPlaylists } from "@/server/youtube/client";
import { planInputSchema, type PlanInput } from "./input";
import type { ActivePlanRef } from "./start-gate";
import {
  SIGNED_OUT_MESSAGE,
  SUGGESTION_LIMIT_MESSAGE,
  SetupError,
  planErrorMessage,
} from "./messages";
import { startGateFor } from "./start-gate-server";
import { suggestPlaylists, type Suggestion } from "./suggest";

// Nothing in this file may log emails, tokens, API keys or session data.

export type SuggestState =
  | { status: "idle" }
  | { status: "error"; message: string; activePlan?: ActivePlanRef | null }
  | { status: "ok"; input: PlanInput; suggestions: Suggestion[] };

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

  const limiter = getUsageLimiter();
  const turn = await limiter.consume(`suggest:${user.id}`, DAILY_CAPS.planSuggestions);
  if (!turn.allowed) return { status: "error", message: SUGGESTION_LIMIT_MESSAGE };

  try {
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
        search: (query) => searchPlaylists(query, { apiKey: youtubeKey, cache }),
        loadPlaylist: (id) => fetchPlaylist(id, { apiKey: youtubeKey, cache }),
        provider: withDailyCap(provider, limiter, user.id),
        cache,
      },
      parsed.data,
    );
    return { status: "ok", input: parsed.data, suggestions };
  } catch (error) {
    return { status: "error", message: planErrorMessage(error, showSetupDetail) };
  }
}
