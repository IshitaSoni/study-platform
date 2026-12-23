import { describe, expect, it } from "vitest";
import { AiOutputError, AiProviderError } from "@/server/ai";
import { AiCapError } from "@/server/ai/usage";
import { TooFewQuestionsError } from "./generate";
import { QUIZ_BUSY, QUIZ_TIMEOUT, QUIZ_TOO_FEW, quizErrorMessage, refusalMessage } from "./messages";

describe("quiz messages", () => {
  it("explains each failure in plain words", () => {
    expect(quizErrorMessage(new TooFewQuestionsError(3))).toBe(QUIZ_TOO_FEW);
    expect(quizErrorMessage(new AiOutputError("bad"))).toBe(QUIZ_TOO_FEW);
    expect(quizErrorMessage(new AiProviderError("x", 429))).toBe(QUIZ_BUSY);
    expect(quizErrorMessage(new AiProviderError("x", undefined, { category: "timeout" }))).toBe(QUIZ_TIMEOUT);
    expect(quizErrorMessage(new AiProviderError("secret provider text", 402))).toBe("AI features are paused for now. Please try again later.");
    expect(quizErrorMessage(new AiCapError("AI001"))).toMatch(/today’s limit/);
    expect(quizErrorMessage(new AiCapError("AI002"))).toMatch(/paused for everyone until tomorrow/);
    expect(quizErrorMessage(new AiCapError("AI003"))).toMatch(/paused for everyone until 1 /);
  });

  it("never shows provider text", () => {
    expect(quizErrorMessage(new AiProviderError("secret provider text", 500))).not.toContain("secret");
  });

  it("names the reset day when the week's quizzes are used", () => {
    expect(refusalMessage("weekly_limit", { limit: 3, resetsOn: "2026-12-28" })).toBe(
      "You’ve used this week’s 3 quizzes. More on Monday 28 December.",
    );
    expect(refusalMessage("not_active")).toMatch(/active plan/);
  });
});
