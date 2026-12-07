import { describe, expect, it } from "vitest";
import { AiOutputError, AiProviderError } from "@/server/ai";
import { AiCapError } from "@/server/ai/usage";
import { YouTubeApiError } from "@/server/youtube/client";
import { GENERIC_PLAN_MESSAGE, SetupError, planErrorMessage } from "./messages";

describe("planErrorMessage", () => {
  it("explains a rate limit from the AI service", () => {
    expect(planErrorMessage(new AiProviderError("x", 429))).toMatch(/busy/);
  });

  it("explains other AI service failures differently", () => {
    expect(planErrorMessage(new AiProviderError("x", 500))).toMatch(/not available/);
  });

  it("explains the daily cap", () => {
    expect(planErrorMessage(new AiCapError())).toMatch(/today/);
  });

  it("explains unusable model output", () => {
    expect(planErrorMessage(new AiOutputError("bad json", "raw"))).toMatch(/could not rank/);
  });

  it("separates YouTube quota from other YouTube failures", () => {
    expect(planErrorMessage(new YouTubeApiError("x", 403))).toMatch(/limiting/);
    expect(planErrorMessage(new YouTubeApiError("x", 500))).toMatch(/could not reach/);
  });

  it("hides setup details from students but can show them while developing", () => {
    const error = new SetupError("GEMINI_MODEL is not set");
    expect(planErrorMessage(error)).not.toMatch(/GEMINI/);
    expect(planErrorMessage(error, true)).toContain("GEMINI_MODEL is not set");
  });

  it("never passes provider or YouTube text through", () => {
    const secret = "internal detail sk-12345";
    for (const error of [new AiProviderError(secret, 500), new YouTubeApiError(secret, 500), new Error(secret)]) {
      expect(planErrorMessage(error)).not.toContain(secret);
    }
    expect(planErrorMessage(new Error("x"))).toBe(GENERIC_PLAN_MESSAGE);
  });
});
