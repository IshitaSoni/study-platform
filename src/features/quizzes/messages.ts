import { AiOutputError, AiProviderError } from "@/server/ai";
import { AiCapError } from "@/server/ai/usage";
import { aiCapMessage, aiFailureMessage } from "@/features/plans/messages";
import { TooFewQuestionsError } from "./generate";
import { limitReachedText } from "./rules";

export const QUIZ_BUSY = "The quiz service is busy. Please try again in a few minutes.";
export const QUIZ_TIMEOUT = "Writing your quiz took too long. Please try again in a few minutes.";
export const QUIZ_TOO_FEW = "We couldn’t write a good quiz for this section right now. Please try again later.";
export const QUIZ_GENERIC = "Something went wrong with the quiz. Please try again.";

export type QuizRefusalReason =
  | "not_active"
  | "not_finished"
  | "weekly_limit"
  | "bad_answers"
  | "not_in_plan"
  | "replaced"
  | "not_opened"
  | "incomplete"
  | "failed";

/** A student-safe message for a database refusal. */
export function refusalMessage(reason: QuizRefusalReason, allowance?: { limit: number; resetsOn: string }): string {
  switch (reason) {
    case "not_active":
      return "Quizzes can only be taken on an active plan. Resume the plan to take this quiz.";
    case "not_finished":
      return "Finish every video in this section first.";
    case "weekly_limit":
      return allowance ? limitReachedText(allowance.limit, allowance.resetsOn) : "You’ve used this week’s quizzes.";
    case "bad_answers":
      return "Please answer every question.";
    case "replaced":
      return "This quiz was replaced with a new one. Go back to your plan to open it.";
    case "not_opened":
      return "Open this quiz from your plan first.";
    default:
      return QUIZ_GENERIC;
  }
}

/** A student-safe message for a failure while writing a quiz. Nothing from the provider is shown. */
export function quizErrorMessage(error: unknown, showSetupDetail = false): string {
  if (error instanceof TooFewQuestionsError) return QUIZ_TOO_FEW;
  if (error instanceof AiCapError) return aiCapMessage(error);
  if (error instanceof AiProviderError) {
    if (error.category === "busy") return QUIZ_BUSY;
    if (error.category === "timeout") return QUIZ_TIMEOUT;
    return aiFailureMessage(error, showSetupDetail) ?? QUIZ_GENERIC;
  }
  if (error instanceof AiOutputError) return QUIZ_TOO_FEW;
  return aiFailureMessage(error, showSetupDetail) ?? QUIZ_GENERIC;
}
