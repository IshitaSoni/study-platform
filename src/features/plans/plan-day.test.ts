import { describe, expect, it } from "vitest";
import type { GoalItem } from "./overview";
import { completionText, doneOn, paceText, planDayText, welcomeBackText } from "./plan-day";

describe("planDayText", () => {
  const text = (today: string) => planDayText("2026-12-01", "2026-12-30", today);

  it("counts calendar days from the start", () => {
    expect(text("2026-12-01")).toBe("Day 1 of 30 · 29 days to go");
    expect(text("2026-12-29")).toBe("Day 29 of 30 · 1 day to go");
  });

  it("names the last day, days past the end, and a plan that has not started", () => {
    expect(text("2026-12-30")).toBe("Day 30 of 30 · last day");
    expect(text("2027-01-02")).toBe("Day 33 of 30 · 3 days past your planned end");
    expect(text("2026-11-30")).toBe("Starts on 1 December 2026");
  });
});

describe("paceText", () => {
  it("says on track, or how far behind", () => {
    const item: GoalItem = {
      item: { videoId: "a", startSeconds: null, endSeconds: null },
      date: "2026-12-01",
      state: "overdue",
      seconds: 900,
    };
    expect(paceText({ catchUp: [], catchUpSeconds: 0 })).toBe("On track");
    expect(paceText({ catchUp: [item], catchUpSeconds: 900 })).toBe("Behind: 1 video, about 15 min");
    expect(paceText({ catchUp: [item, item], catchUpSeconds: 1500 })).toBe("Behind: 2 videos, about 25 min");
  });
});

describe("completion", () => {
  it("is done on the day of the last video, and only when every video is done", () => {
    const days = new Map([
      ["a", "2026-12-05"],
      ["b", "2026-12-03"],
    ]);
    expect(doneOn(["a", "b"], days)).toBe("2026-12-05");
    expect(doneOn(["a", "b", "c"], days)).toBeNull();
    expect(doneOn([], days)).toBeNull();
  });

  it("compares with the planned end", () => {
    expect(completionText("2026-12-30", "2026-12-30")).toBe("You finished on time.");
    expect(completionText("2026-12-28", "2026-12-30")).toBe("You finished 2 days early.");
    expect(completionText("2026-12-31", "2026-12-30")).toBe("You finished 1 day late.");
  });
});

it("welcomes the student back with the new end date", () => {
  expect(welcomeBackText(2, "2027-01-07")).toBe("You've been away 2 days. Your plan now ends on 7 January 2027.");
});
