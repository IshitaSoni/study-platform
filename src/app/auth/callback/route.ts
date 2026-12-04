import { NextResponse, type NextRequest } from "next/server";
import { safeRedirectPath } from "@/features/auth/redirect";
import { createClient } from "@/server/db/supabase-server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  let path = "/login?error=link";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) path = safeRedirectPath(request.nextUrl.searchParams.get("next"));
  }

  const response = NextResponse.redirect(new URL(path, request.nextUrl.origin));
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
