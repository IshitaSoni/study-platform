import { describe, expect, it } from "vitest";
import { daysNeeded, linkEstimate, linkPlanDefaults } from "./estimate";
import { studyBudgetSeconds } from "./scheduler";

const H = 3600;
// The example from the review: 128 videos, 20 h 47 min.
const total = 20 * H + 47 * 60;

describe("daysNeeded", () => {
  it("uses 80% of the daily time and a review day every 7th day", () => {
    // 1,247 min at 72 usable min a day = 18 study days; with days 7 and 14 for review, 20 days.
    expect(daysNeeded(total, 90)).toBe(20);
    expect(studyBudgetSeconds(20, 90)).toBeGreaterThanOrEqual(total);
    expect(studyBudgetSeconds(19, 90)).toBeLessThan(total);
  });

  it("gives 1 day for a short playlist and null past 365 days", () => {
    expect(daysNeeded(10 * 60, 30)).toBe(1);
    expect(daysNeeded(0, 30)).toBe(1);
    expect(daysNeeded(1000 * H, 10)).toBeNull();
  });
});

describe("linkPlanDefaults", () => {
  it("starts at an hour a day with the days that takes, and no level", () => {
    expect(linkPlanDefaults(total)).toEqual({ durationDays: String(daysNeeded(total, 60)), dailyMinutes: 60 });
  });

  it("never suggests more than 365 days", () => {
    expect(linkPlanDefaults(1000 * H).durationDays).toBe("365");
  });
});

describe("linkEstimate", () => {
  const base = { videoCount: 128, totalSec: total };

  it("says how many days the playlist takes at the chosen minutes", () => {
    expect(linkEstimate({ ...base, durationDays: "20", dailyMinutes: 90 })).toEqual({
      line: "128 videos, 20 h 47 min: at 1 h 30 min a day that is about 20 days.",
      warning: null,
      valid: true,
    });
  });

  it("warns when the chosen days cannot hold the playlist, but still allows the preview", () => {
    const result = linkEstimate({ ...base, durationDays: "14", dailyMinutes: 90 });
    expect(result.warning).toBe(
      "14 days are probably not enough. Choose about 20 days or more time a day, or leave out some sections in the next step.",
    );
    expect(result.valid).toBe(true);
  });

  it("warns when even a year is not enough", () => {
    const result = linkEstimate({ videoCount: 300, totalSec: 1000 * H, durationDays: "365", dailyMinutes: 10 });
    expect(result.line).toContain("more than 365 days");
    expect(result.warning).toContain("Even 365 days is not enough");
  });

  it.each([
    ["", "90"],
    ["0", "90"],
    ["366", "90"],
    ["2.5", "90"],
    ["abc", "90"],
  ])("refuses days %j", (durationDays, dailyMinutes) => {
    const result = linkEstimate({ ...base, durationDays, dailyMinutes: Number(dailyMinutes) });
    expect(result.valid).toBe(false);
    expect(result.warning).toBe("Choose between 1 and 365 days.");
  });

  it("waits for a valid time (the time fields show their own message)", () => {
    expect(linkEstimate({ ...base, durationDays: "20", dailyMinutes: null })).toEqual({ line: null, warning: null, valid: false });
  });

  it("shows hours and minutes in the warning too", () => {
    expect(linkEstimate({ ...base, durationDays: "30", dailyMinutes: 10 }).line).toContain("at 10 min a day");
    expect(linkEstimate({ videoCount: 300, totalSec: 5000 * H, durationDays: "365", dailyMinutes: 600 }).warning).toContain("at 10 h a day");
  });

  it("uses the singular for one video and one day", () => {
    expect(linkEstimate({ videoCount: 1, totalSec: 600, durationDays: "1", dailyMinutes: 30 }).line).toBe(
      "1 video, 10 min: at 30 min a day that is about 1 day.",
    );
  });
});
