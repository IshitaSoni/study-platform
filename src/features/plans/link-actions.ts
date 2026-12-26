"use server";

import { getCache } from "@/server/cache";
import { getVerifiedUser } from "@/server/db/auth";
import { consumeUsage, usageStatus } from "@/server/db/usage";
import { fetchPlaylist } from "@/server/youtube/client";
import { MAX_PLAYLIST_VIDEOS } from "./limits";
import { checkPlaylistLink, type LinkSummary } from "./link";
import { SIGNED_OUT_MESSAGE, SetupError, planErrorMessage } from "./messages";
import type { ActivePlanRef } from "./start-gate";
import { startGateFor } from "./start-gate-server";

// Never log the pasted link, the playlist, emails or user ids: only the outcome category.

export type LinkCheckState =
  | { status: "idle" }
  | { status: "error"; message: string; activePlan?: ActivePlanRef | null }
  | { status: "ok"; summary: LinkSummary; linksLeft: number | null; checkedAt: number };

const showSetupDetail = process.env.NODE_ENV !== "production";

export async function checkPlaylistLinkAction(_previous: LinkCheckState, formData: FormData): Promise<LinkCheckState> {
  const user = await getVerifiedUser();
  if (!user) return { status: "error", message: SIGNED_OUT_MESSAGE };

  // Before anything that costs YouTube quota: free accounts get one active plan.
  try {
    const gate = await startGateFor(user.id);
    if (!gate.allowed) return { status: "error", message: gate.message, activePlan: gate.plan };
  } catch {
    return { status: "error", message: planErrorMessage(null) };
  }

  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) return { status: "error", message: planErrorMessage(new SetupError("YOUTUBE_API_KEY is not set"), showSetupDetail) };

  const result = await checkPlaylistLink(formData.get("link"), {
    fetchPlaylist: (id, beforeApiCall) =>
      fetchPlaylist(id, { apiKey, cache: getCache(), maxVideos: MAX_PLAYLIST_VIDEOS, beforeApiCall }),
    countCheck: () => consumeUsage("playlist_link"),
    showSetupDetail,
  });
  console.info("[plans] link check", { outcome: result.ok ? "ok" : result.outcome });
  if (!result.ok) return { status: "error", message: result.message };

  const linksLeft = await usageStatus().then((s) => s.playlistLinksLeft).catch(() => null);
  return { status: "ok", summary: result.summary, linksLeft, checkedAt: Date.now() };
}
