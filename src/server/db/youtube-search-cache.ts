import "server-only";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { supabaseEnv } from "@/lib/supabase/env";
import type { PlaylistSearchResult } from "@/server/youtube/client";
import { ServiceKeyMissingError } from "./catalogue";
import type { Database } from "./types";

/**
 * The shared cache of YouTube playlist searches (public.youtube_searches). It holds public
 * YouTube data only (playlist id, title, channel, description) under the normalised subject,
 * never a student id. Row-level security is on with no policies, so only the service role can
 * use it; that key is used here for this one table only. Entries older than 7 days are ignored
 * here and deleted by the database on every save.
 */

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const resultsSchema = z.array(
  z.object({ id: z.string().min(1), title: z.string(), channelTitle: z.string(), description: z.string() }),
);

function admin() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) throw new ServiceKeyMissingError();
  const { url } = supabaseEnv();
  return createClient<Database>(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** The cached results for this key, or null if missing, older than 7 days or damaged. */
export async function getCachedSearch(key: string): Promise<PlaylistSearchResult[] | null> {
  const since = new Date(Date.now() - MAX_AGE_MS).toISOString();
  const { data, error } = await admin()
    .from("youtube_searches")
    .select("results")
    .eq("query_key", key)
    .gt("fetched_at", since)
    .maybeSingle();
  if (error) {
    console.error("[db] youtube_searches read failed", error.code ?? "unknown");
    return null;
  }
  if (!data) return null;
  const parsed = resultsSchema.safeParse(data.results);
  return parsed.success ? parsed.data : null;
}

export async function saveSearch(key: string, results: PlaylistSearchResult[]): Promise<void> {
  const clean = results.map(({ id, title, channelTitle, description }) => ({ id, title, channelTitle, description }));
  const { error } = await admin()
    .from("youtube_searches")
    .upsert({ query_key: key, results: clean, fetched_at: new Date().toISOString() }, { onConflict: "query_key" });
  if (error) console.error("[db] youtube_searches save failed", error.code ?? "unknown");
}
