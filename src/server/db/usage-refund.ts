import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "@/lib/supabase/env";
import { ServiceKeyMissingError } from "./catalogue";
import type { Database } from "./types";

/**
 * Gives back one counted AI call. Students cannot call refund_ai_call, so this uses the service
 * role key. That key is used here for this one function only, and only when the AI provider
 * answered HTTP 402 (prepaid balance empty). The row is marked refunded, not deleted, so the
 * real number of calls stays visible.
 */
export async function refundAiCall(eventId: number): Promise<void> {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) throw new ServiceKeyMissingError();
  const { url } = supabaseEnv();
  const admin = createClient<Database>(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await admin.rpc("refund_ai_call", { p_id: eventId });
  if (error) {
    // Error code only.
    console.error("[db] refund_ai_call failed", error.code ?? "unknown");
    throw new Error("Could not refund the AI call.");
  }
}
