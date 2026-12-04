import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/server/db/types";
import { supabaseEnv } from "./env";

/** Supabase client for Client Components. Row-level security applies. */
export function createClient() {
  const { url, anonKey } = supabaseEnv();
  return createBrowserClient<Database>(url, anonKey);
}
