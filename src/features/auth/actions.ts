"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getVerifiedUser } from "@/server/db/auth";
import { setInitialTimezone, setTimezone } from "@/server/db/profiles";
import { createClient } from "@/server/db/supabase-server";
import { GENERIC_MESSAGE, signInErrorMessage } from "./messages";
import { isValidTimeZone } from "./timezone";

// Nothing in this file may log emails, tokens or session data.

export type SignInState = { status: "idle" | "sent" | "error"; message: string };

async function callbackUrl() {
  // Supabase only follows this if it is on the project's Redirect URLs list.
  const origin = (await headers()).get("origin");
  return origin ? `${origin}/auth/callback` : null;
}

export async function sendSignInLink(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const email = z.email().safeParse(String(formData.get("email") ?? "").trim());
  if (!email.success) return { status: "error", message: "Enter a valid email address." };

  const emailRedirectTo = await callbackUrl();
  if (!emailRedirectTo) return { status: "error", message: GENERIC_MESSAGE };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: email.data,
    options: { emailRedirectTo },
  });
  if (error) return { status: "error", message: signInErrorMessage(error) };

  return {
    status: "sent",
    message: "Check your email for a sign-in link, and open it in this browser.",
  };
}

export async function signInWithGoogle(): Promise<SignInState> {
  const redirectTo = await callbackUrl();
  if (!redirectTo) return { status: "error", message: GENERIC_MESSAGE };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo },
  });
  if (error || !data.url) {
    return { status: "error", message: signInErrorMessage(error ?? {}) };
  }
  redirect(data.url);
}

export async function signOut() {
  const supabase = await createClient();
  // "local" signs out this browser only, not the student's other devices.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/");
}

export async function saveInitialTimezone(timezone: string) {
  const parsed = z.string().refine(isValidTimeZone).safeParse(timezone);
  const user = await getVerifiedUser();
  if (!parsed.success || !user) return;
  await setInitialTimezone(user.id, parsed.data);
}

/** The student asked for days to be counted in this timezone from now on. */
export async function saveTimezone(timezone: string): Promise<{ ok: boolean }> {
  const parsed = z.string().refine(isValidTimeZone).safeParse(timezone);
  const user = await getVerifiedUser();
  if (!parsed.success || !user) return { ok: false };
  try {
    await setTimezone(user.id, parsed.data);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
