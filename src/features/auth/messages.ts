export const RATE_LIMIT_MESSAGE =
  "Too many sign-in attempts. Please wait a few minutes, then try again.";
export const GENERIC_MESSAGE = "We could not sign you in just now. Please try again.";
export const LINK_ERROR_MESSAGE =
  "That sign-in did not work. A link may have expired, been used already, or been opened in a different browser. Please try again.";

/** Turns a Supabase auth error into a message that is safe to show a student. */
export function signInErrorMessage(error: { status?: number; code?: string }): string {
  const limited = error.status === 429 || /rate_limit/.test(error.code ?? "");
  return limited ? RATE_LIMIT_MESSAGE : GENERIC_MESSAGE;
}
