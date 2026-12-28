import "server-only";
import { AiCapError, LinkCapError, SearchCapError, type UsageCounter, type UsageKind } from "@/server/ai/usage";
import { createClient } from "./supabase-server";
import { refundAiCall } from "./usage-refund";

/**
 * The shared usage caps, with the student's own session. consume_usage counts as the signed-in
 * student; the limits live in the database (migration 20261222090000).
 */

/** The cap error for a database error code, or null for anything else. */
export function capError(code: string | undefined): AiCapError | SearchCapError | LinkCapError | null {
  if (code === "AI001" || code === "AI002" || code === "AI003") return new AiCapError(code);
  if (code === "YT001" || code === "YT002") return new SearchCapError(code);
  if (code === "YT003" || code === "YT004") return new LinkCapError(code);
  return null;
}

export async function consumeUsage(kind: UsageKind): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("consume_usage", { p_kind: kind });
  if (error) {
    const cap = capError(error.code);
    if (cap) throw cap;
    console.error("[db] consume_usage failed", error.code ?? "unknown");
    throw new Error("Could not check the usage limit.");
  }
  return data;
}

export const dbUsageCounter: UsageCounter = { consume: consumeUsage, refundAiCall };

export interface UsageStatus {
  /** "day" or "month" when new AI work is paused for everyone. */
  aiPaused: "day" | "month" | null;
  aiResumesOn: string | null;
  aiCallsLeft: number;
  planSearchesLeft: number;
  youtubeSearchPaused: boolean;
  /** Playlist-link checks the student can still make today (their 10, or what is left for everyone). */
  playlistLinksLeft: number;
}

export async function usageStatus(): Promise<UsageStatus> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("usage_status").single();
  if (error || !data) {
    console.error("[db] usage_status failed", error?.code ?? "unknown");
    throw new Error("Could not read the usage limits.");
  }
  return {
    aiPaused: data.ai_paused === "day" || data.ai_paused === "month" ? data.ai_paused : null,
    aiResumesOn: data.ai_resumes_on,
    aiCallsLeft: data.ai_calls_left,
    planSearchesLeft: data.plan_searches_left,
    youtubeSearchPaused: data.youtube_search_paused,
    playlistLinksLeft: data.playlist_links_left,
  };
}
