import { createClient } from "./supabase-server";

export async function getTimezone(userId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("timezone").eq("id", userId).maybeSingle();
  return data?.timezone ?? null;
}

/** Sets the timezone only while it is still the default. Touches no other column. */
export async function setInitialTimezone(userId: string, timezone: string) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ timezone })
    .eq("id", userId)
    .eq("timezone", "UTC");
  if (error) throw new Error("Could not save the timezone.");
}

/** Changes the timezone. Days already recorded keep their date. Touches no other column. */
export async function setTimezone(userId: string, timezone: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ timezone }).eq("id", userId);
  if (error) throw new Error("Could not save the timezone.");
}
