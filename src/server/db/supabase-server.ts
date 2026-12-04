import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { supabaseEnv } from "@/lib/supabase/env";
import type { Database } from "./types";

/**
 * Cookie-based client acting as the signed-in user, so row-level security
 * applies. Create a new one for every request.
 */
export async function createClient() {
  // Supabase reads the clock to check session expiry, so wait for a real request.
  // cookies() alone is not enough: it also resolves during runtime prerendering.
  await connection();
  const cookieStore = await cookies();
  const { url, anonKey } = supabaseEnv();

  return createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Server Components cannot write cookies; the proxy refreshes them.
        }
      },
    },
  });
}
