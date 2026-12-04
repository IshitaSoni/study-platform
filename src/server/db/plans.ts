import { createClient } from "./supabase-server";

/** Plans of one student, read with their own session (RLS applies). */
export async function listPlans(userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("plans")
    .select("id, subject, level, status, start_date, duration_days")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw new Error("Could not load plans.");
  return data;
}
