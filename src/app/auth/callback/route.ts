import { NextResponse, type NextRequest } from "next/server";
import { landingPathFor } from "@/features/auth/landing-path";
import { createClient } from "@/server/db/supabase-server";

// After sign-in or sign-up: a student with no plans goes to the plan form, others to the
// dashboard (postSignInPath). Only internal paths are ever used.
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  let path = "/login?error=link";

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error && data.user) path = await landingPathFor(data.user.id, request.nextUrl.searchParams.get("next"));
  }

  const response = NextResponse.redirect(new URL(path, request.nextUrl.origin));
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
