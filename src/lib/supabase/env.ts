// Public Supabase settings only. The service role key is never read here.
// The NEXT_PUBLIC_ names must be referenced literally so Next.js can inline them.
export function supabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error("Supabase URL and anon key are not configured.");
  }
  return { url, anonKey };
}
