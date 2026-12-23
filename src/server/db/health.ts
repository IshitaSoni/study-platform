import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "@/lib/supabase/env";
import type { Database } from "./types";

/**
 * One trivial read, so Supabase sees activity (the free plan pauses a project after a week
 * without any). Uses the public anon key: row-level security lets anon read no rows, so the
 * query runs in Postgres but returns no data. Never the service role key.
 */
export async function databaseReachable(): Promise<boolean> {
  try {
    const { url, anonKey } = supabaseEnv();
    const db = createClient<Database>(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await db.from("playlists").select("id", { head: true }).limit(1);
    return !error;
  } catch {
    return false;
  }
}
