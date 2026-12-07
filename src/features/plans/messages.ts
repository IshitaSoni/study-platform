import { AiOutputError, AiProviderError } from "@/server/ai";
import { AiCapError } from "@/server/ai/usage";
import { YouTubeApiError } from "@/server/youtube/client";

/** A required environment variable is missing. The detail names variables only, never values. */
export class SetupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SetupError";
  }
}

export const GENERIC_PLAN_MESSAGE = "Something went wrong. Please try again.";
export const SIGNED_OUT_MESSAGE = "Please sign in again to continue.";
export const SUGGESTION_LIMIT_MESSAGE =
  "You have reached today’s limit for playlist searches. Please try again tomorrow.";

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
  if (error instanceof AiCapError) {
    return "You have reached today’s limit for AI suggestions. Please try again tomorrow.";
  }
  if (error instanceof AiProviderError) {
    return error.status === 429
      ? "The AI service is busy right now. Please try again in a minute."
      : "The AI service is not available right now. Please try again soon.";
  }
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
