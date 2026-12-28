import { describe, expect, it } from "vitest";
import { daysNeeded, linkEstimate, linkPlanDefaults } from "./estimate";
import { daysNeededFor } from "./scheduler";

const H = 3600;
const M = 60;
// 128 videos, 20 h 47 min in total, each under 10 minutes.
const short = Array.from({ length: 128 }, (_, i) => (i < 127 ? 585 : 20 * H + 47 * M - 127 * 585));
const total = short.reduce((a, b) => a + b, 0);

describe("daysNeeded", () => {
  it("is the planner's own count", () => {
    expect(daysNeeded(short, 90)).toBe(daysNeededFor(short, 90));
  });

  it("gives 1 day for a short playlist and null past 365 days", () => {
    expect(daysNeeded([600], 30)).toBe(1);
    expect(daysNeeded(Array.from({ length: 300 }, () => 10 * H), 10)).toBeNull();
  });
});

describe("linkPlanDefaults", () => {
  it("starts at an hour a day with exactly the days that needs", () => {
    expect(linkPlanDefaults(short)).toEqual({ durationDays: String(daysNeededFor(short, 60)), dailyMinutes: 60, fits: true });
  });

  it("raises the time a day in 15-minute steps when an hour a day would take over a year", () => {
    const long = Array.from({ length: 300 }, () => 100 * M); // 500 h of lectures
    const result = linkPlanDefaults(long);
    expect(result.fits).toBe(true);
    expect(result.dailyMinutes).toBeGreaterThan(60);
    expect((result.dailyMinutes - 60) % 15).toBe(0);
    expect(daysNeededFor(long, result.dailyMinutes)).toBe(Number(result.durationDays));
    expect(Number(result.durationDays)).toBeLessThanOrEqual(365);
  });

  it("says so when even 10 h a day for a year is not enough", () => {
    const huge = Array.from({ length: 300 }, () => 12 * H);
    expect(linkPlanDefaults(huge)).toEqual({ durationDays: "365", dailyMinutes: 600, fits: false });
  });
});

describe("linkEstimate", () => {
  const base = { videoCount: 128, totalSec: total, videoSeconds: short };
  const needed = daysNeededFor(short, 90);

  it("says how many days the playlist takes at the chosen time", () => {
    expect(linkEstimate({ ...base, durationDays: String(needed), dailyMinutes: 90 })).toEqual({
      line: `128 videos, 20 h 47 min: at 1 h 30 min a day that is ${needed} days.`,
      warning: null,
      valid: true,
    });
  });

  it("warns when the chosen days cannot hold the playlist, but still allows the preview", () => {
    const result = linkEstimate({ ...base, durationDays: "14", dailyMinutes: 90 });
    expect(result.warning).toBe(
      `14 days are not enough. Choose ${needed} days or more time a day, or leave out some sections in the next step.`,
    );
    expect(result.valid).toBe(true);
  });

  it("warns when even a year is not enough", () => {
    const huge = Array.from({ length: 300 }, () => 10 * H);
    const result = linkEstimate({ videoCount: 300, totalSec: 3000 * H, videoSeconds: huge, durationDays: "365", dailyMinutes: 10 });
    expect(result.line).toContain("more than 365 days");
    expect(result.warning).toContain("Even 365 days is not enough at 10 min a day");
  });

  it.each(["", "0", "366", "2.5", "abc"])("refuses days %j", (durationDays) => {
    const result = linkEstimate({ ...base, durationDays, dailyMinutes: 90 });
    expect(result.valid).toBe(false);
    expect(result.warning).toBe("Choose between 1 and 365 days.");
  });

  it("waits for a valid time (the time fields show their own message)", () => {
    expect(linkEstimate({ ...base, durationDays: "20", dailyMinutes: null })).toEqual({ line: null, warning: null, valid: false });
  });

  it("uses the singular for one video and one day", () => {
    expect(linkEstimate({ videoCount: 1, totalSec: 600, videoSeconds: [600], durationDays: "1", dailyMinutes: 30 }).line).toBe(
      "1 video, 10 min: at 30 min a day that is 1 day.",
    );
  });
});
