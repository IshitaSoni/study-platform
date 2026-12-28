import { AiConfigError, AiOutputError, AiProviderError } from "@/server/ai";
import { AiCapError, SearchCapError } from "@/server/ai/usage";
import { YouTubeApiError } from "@/server/youtube/client";

/** A required environment variable is missing. The detail names variables only, never values. */
export class SetupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SetupError";
  }
}

const NOT_AVAILABLE = "The AI service is not available right now. Please try again later.";

/** HTTP 402: the prepaid AI balance is empty. */
export const AI_PAUSED_MESSAGE = "AI features are paused for now. Please try again later.";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The first day of next month (UTC), as "1 January". */
export function nextMonthStart(now: Date = new Date()): string {
  return `1 ${MONTHS[(now.getUTCMonth() + 1) % 12]}`;
}

/** What a student sees when an AI cap is reached. */
export function aiCapMessage(error: AiCapError, now: Date = new Date()): string {
  switch (error.code) {
    case "AI002":
      return "New quizzes and plans are paused for everyone until tomorrow. Quizzes you’ve already opened still work.";
    case "AI003":
      return `New quizzes and plans are paused for everyone until ${nextMonthStart(now)}. Quizzes you’ve already opened still work.`;
    default:
      return "You’ve reached today’s limit for AI features. Try again tomorrow.";
  }
}

/** Setting names for a provider, so a setup message points at the right variable. */
function settingNames(provider: string | undefined) {
  return provider === "claude"
    ? { key: "ANTHROPIC_API_KEY", model: "ANTHROPIC_MODEL" }
    : { key: "GEMINI_API_KEY", model: "GEMINI_MODEL" };
}

/**
 * A student-safe message for a failed AI call, or null if `error` is not an AI failure.
 * Setup problems (missing setting, rejected key, unknown model) are named in development
 * only; students see that the service is unavailable.
 */
export function aiFailureMessage(error: unknown, showSetupDetail = false): string | null {
  if (error instanceof AiConfigError) {
    return showSetupDetail ? `Setup needed: ${error.message}.` : NOT_AVAILABLE;
  }
  if (error instanceof AiCapError) return aiCapMessage(error);
  if (!(error instanceof AiProviderError)) return null;

  const names = settingNames(error.provider);
  switch (error.category) {
    case "busy":
      return "The AI service is busy right now. Please try again in a minute.";
    case "balance":
      return AI_PAUSED_MESSAGE;
    case "timeout":
      return "The AI took too long to answer. Please try again in a few minutes.";
    case "network":
      return "We could not reach the AI service. Please try again in a minute.";
    case "auth":
      return showSetupDetail
        ? `Setup needed: the AI service rejected the API key. Check ${names.key}.`
        : NOT_AVAILABLE;
    case "model_not_found":
      return showSetupDetail
        ? `Setup needed: the AI service does not know the model in ${names.model}. Check the current model names.`
        : NOT_AVAILABLE;
    case "blocked":
      return "The AI could not answer for this subject. Please try different wording.";
    case "server":
      return "The AI service is not available right now. Please try again soon.";
    default: {
      // bad_request, empty, unknown: the cause is on our side or unclear.
      const detail = showSetupDetail
        ? ` (AI error: ${[error.status ?? "no status", error.code].filter(Boolean).join(" ")})`
        : "";
      return `The AI service could not handle this request. Please try again.${detail}`;
    }
  }
}

export const GENERIC_PLAN_MESSAGE = "Something went wrong. Please try again.";
export const SIGNED_OUT_MESSAGE = "Please sign in again to continue.";
export const SUGGESTION_LIMIT_MESSAGE =
  "You’ve used today’s playlist searches. You can still paste a playlist link below, or search again tomorrow.";
export const SEARCH_PAUSED_MESSAGE =
  "Playlist search is paused until tomorrow. Subjects someone searched this week still work, and you can paste a playlist link below.";

/** From this many searches left (after the 7th of 10), the results say how many are left. */
export const SEARCHES_LEFT_NOTICE_AT = 3;

/** "You have N searches left today", or null while plenty are left. */
export function searchesLeftText(left: number | null): string | null {
  if (left === null || left > SEARCHES_LEFT_NOTICE_AT) return null;
  if (left <= 0) return "You have no searches left today. You can still paste a playlist link below.";
  return `You have ${left} ${left === 1 ? "search" : "searches"} left today.`;
}

/**
 * A message that is safe to show a student. Nothing from the provider or YouTube is passed
 * through, because those messages can contain internal details.
 * `showSetupDetail` is for local development only, so a missing setting is easy to find.
 */
export function planErrorMessage(error: unknown, showSetupDetail = false): string {
  if (error instanceof SetupError) {
    return showSetupDetail
      ? `Setup needed: ${error.message}`
      : "Playlist suggestions are not available right now. Please try again later.";
  }
  if (error instanceof SearchCapError) {
    return error.code === "YT002" ? SEARCH_PAUSED_MESSAGE : SUGGESTION_LIMIT_MESSAGE;
  }
  const ai = aiFailureMessage(error, showSetupDetail);
  if (ai) return ai;
  if (error instanceof AiOutputError) {
    return "We could not rank the playlists this time. Please try again.";
  }
  if (error instanceof YouTubeApiError) {
    return error.status === 403 || error.status === 429
      ? "YouTube is limiting requests right now. Please try again later."
      : "We could not reach YouTube. Please try again.";
  }
  return GENERIC_PLAN_MESSAGE;
}
