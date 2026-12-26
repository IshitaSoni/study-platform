import { describe, expect, it } from "vitest";
import { AiConfigError, AiOutputError, AiProviderError } from "@/server/ai";
import { AiCapError, SearchCapError } from "@/server/ai/usage";
import { YouTubeApiError } from "@/server/youtube/client";
import { GENERIC_PLAN_MESSAGE, SetupError, aiCapMessage, planErrorMessage, searchesLeftText } from "./messages";

describe("planErrorMessage", () => {
  it("explains a rate limit from the AI service", () => {
    expect(planErrorMessage(new AiProviderError("x", 429))).toMatch(/busy/);
  });

  it("explains other AI service failures differently", () => {
    expect(planErrorMessage(new AiProviderError("x", 500))).toMatch(/not available/);
  });

  it("treats an overloaded service (503) as busy, like a rate limit", () => {
    expect(planErrorMessage(new AiProviderError("x", 503))).toMatch(/try again in a minute/);
    expect(planErrorMessage(new AiProviderError("x", 429))).toMatch(/try again in a minute/);
  });

  it("says Setup needed for a rejected key or unknown model in development only", () => {
    const badKey = new AiProviderError("x", 400, { provider: "gemini", code: "API_KEY_INVALID" });
    const noModel = new AiProviderError("x", 404, { provider: "gemini" });
    const claudeKey = new AiProviderError("x", 401, { provider: "claude" });
    expect(planErrorMessage(badKey, true)).toBe(
      "Setup needed: the AI service rejected the API key. Check GEMINI_API_KEY.",
    );
    expect(planErrorMessage(noModel, true)).toMatch(/^Setup needed: .*GEMINI_MODEL/);
    expect(planErrorMessage(claudeKey, true)).toContain("ANTHROPIC_API_KEY");
    for (const error of [badKey, noModel, claudeKey]) {
      expect(planErrorMessage(error, false)).not.toMatch(/Setup needed|GEMINI|ANTHROPIC/);
    }
  });

  it("says Setup needed for a missing AI setting in development only", () => {
    const error = new AiConfigError("GEMINI_MODEL is not set");
    expect(planErrorMessage(error, true)).toBe("Setup needed: GEMINI_MODEL is not set.");
    expect(planErrorMessage(error, false)).not.toMatch(/Setup needed|GEMINI/);
  });

  it("explains an unreachable service and a blocked prompt", () => {
    expect(planErrorMessage(new AiProviderError("x", undefined, { category: "network" }))).toMatch(
      /could not reach the AI service/,
    );
    expect(planErrorMessage(new AiProviderError("x", undefined, { category: "blocked" }))).toMatch(
      /different wording/,
    );
  });

  it("shows the status and code for other refusals in development only", () => {
    const error = new AiProviderError("x", 400, { code: "FAILED_PRECONDITION" });
    expect(planErrorMessage(error, true)).toContain("400 FAILED_PRECONDITION");
    expect(planErrorMessage(error, false)).not.toContain("400");
  });

  it("explains the daily cap", () => {
    expect(planErrorMessage(new AiCapError())).toMatch(/today/);
    expect(planErrorMessage(new AiCapError("AI002"))).toMatch(/paused for everyone until tomorrow/);
    expect(aiCapMessage(new AiCapError("AI003"), new Date("2026-12-22T10:00:00Z"))).toMatch(/until 1 January/);
    expect(planErrorMessage(new AiProviderError("x", 402))).toBe("AI features are paused for now. Please try again later.");
    expect(planErrorMessage(new SearchCapError("YT001"))).toMatch(/used today’s playlist searches.*paste a playlist link/);
    expect(planErrorMessage(new SearchCapError("YT002"))).toMatch(/paste a playlist link/);
    expect(planErrorMessage(new SearchCapError("YT002"))).toMatch(/paused until tomorrow/);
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

describe("searches left", () => {
  it("says nothing until the 7th search, then counts down", () => {
    expect(searchesLeftText(null)).toBeNull();
    expect(searchesLeftText(9)).toBeNull();
    expect(searchesLeftText(4)).toBeNull();
    expect(searchesLeftText(3)).toBe("You have 3 searches left today.");
    expect(searchesLeftText(1)).toBe("You have 1 search left today.");
    expect(searchesLeftText(0)).toMatch(/no searches left today.*paste a playlist link/);
  });
});
