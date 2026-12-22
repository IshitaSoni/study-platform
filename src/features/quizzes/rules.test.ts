import { describe, expect, it } from "vitest";
import {
  allowanceText,
  bestAttempt,
  confirmText,
  limitReachedText,
  lockedText,
  nextExtraVariant,
  passed,
  videosLeft,
} from "./rules";

describe("nextExtraVariant", () => {
  it("writes variant 1 when no extra quiz exists", () => {
    expect(nextExtraVariant([0], [0])).toEqual({ kind: "generate", variant: 1 });
  });
  it("reuses the lowest live extra quiz the student has not opened, without AI", () => {
    expect(nextExtraVariant([0, 1, 2], [0, 1])).toEqual({ kind: "existing", variant: 2 });
  });
  it("writes the next variant once every live one is opened", () => {
    expect(nextExtraVariant([0, 1, 2], [0, 1, 2])).toEqual({ kind: "generate", variant: 3 });
  });
  it("fills a gap left by a retired quiz", () => {
    expect(nextExtraVariant([1, 3], [1, 3])).toEqual({ kind: "generate", variant: 2 });
  });
  it("gives none when all 9 are opened", () => {
    const all = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    expect(nextExtraVariant(all, all)).toEqual({ kind: "none" });
  });
});

describe("allowance words", () => {
  it("counts quizzes left", () => {
    expect(allowanceText(2, 3)).toBe("2 of 3 quizzes left this week");
    expect(allowanceText(0, 3)).toBe("0 of 3 quizzes left this week");
  });
  it("names the reset day", () => {
    expect(limitReachedText(3, "2026-12-28")).toBe("You’ve used this week’s 3 quizzes. More on Monday 28 December.");
  });
  it("confirms before a quiz is used", () => {
    expect(confirmText(3)).toBe("This uses 1 of your 3 quizzes this week.");
  });
});

describe("section state", () => {
  it("counts the videos left before the quiz", () => {
    expect(videosLeft(["a", "b", "c"], new Set(["b"]))).toBe(2);
    expect(videosLeft(["a"], new Set(["a"]))).toBe(0);
    expect(lockedText(3)).toBe("Finish 3 more videos to unlock the quiz");
    expect(lockedText(1)).toBe("Finish 1 more video to unlock the quiz");
  });
});

describe("attempts", () => {
  it("shows the best score and the tries", () => {
    const tries = [
      { score: 3, total: 5, takenAt: "2026-12-20T10:00:00Z" },
      { score: 4, total: 5, takenAt: "2026-12-21T10:00:00Z" },
    ];
    expect(bestAttempt(tries)?.text).toBe("Best 4 of 5 · 2 tries");
    expect(bestAttempt([])).toBeNull();
  });
  it("passes at 4 of 5", () => {
    expect(passed(4, 5)).toBe(true);
    expect(passed(3, 5)).toBe(false);
  });
});
