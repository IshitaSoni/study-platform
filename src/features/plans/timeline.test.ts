import { describe, expect, it } from "vitest";
import type { ScheduleInput } from "./scheduler";
import {
  activeDaysUsed,
  activePeriods,
  makeIsPlanDay,
  pausedSince,
  resumeSchedule,
  type StatusChange,
} from "./timeline";

const active = (changedOn: string): StatusChange => ({ status: "active", changedOn });
const paused = (changedOn: string): StatusChange => ({ status: "paused", changedOn });
const completed = (changedOn: string): StatusChange => ({ status: "completed", changedOn });

describe("activePeriods", () => {
  it("runs to today while the plan is active", () => {
    expect(activePeriods([active("2026-12-01")], "2026-12-05")).toEqual([
      { from: "2026-12-01", to: "2026-12-05" },
    ]);
  });

  it("ends the day before a pause and restarts on the day of resuming", () => {
    const changes = [active("2026-12-01"), paused("2026-12-04"), active("2026-12-10")];
    expect(activePeriods(changes, "2026-12-12")).toEqual([
      { from: "2026-12-01", to: "2026-12-03" },
      { from: "2026-12-10", to: "2026-12-12" },
    ]);
  });

  it("ends the day before the plan is finished, and stays ended", () => {
    const changes = [active("2026-12-01"), completed("2026-12-03")];
    expect(activePeriods(changes, "2026-12-20")).toEqual([{ from: "2026-12-01", to: "2026-12-02" }]);
  });

  it("leaves nothing for a plan paused on the day it started", () => {
    expect(activePeriods([active("2026-12-01"), paused("2026-12-01")], "2026-12-09")).toEqual([]);
  });
});

describe("activeDaysUsed and pausedSince", () => {
  it("counts the active days before today", () => {
    const changes = [active("2026-12-01"), paused("2026-12-04"), active("2026-12-10"), paused("2026-12-12")];
    expect(activeDaysUsed(changes, "2026-12-20")).toBe(5); // 1-3 and 10-11
    expect(pausedSince(changes)).toBe("2026-12-12");
  });

  it("does not count today, and is not paused while active", () => {
    expect(activeDaysUsed([active("2026-12-01")], "2026-12-01")).toBe(0);
    expect(pausedSince([active("2026-12-01")])).toBeNull();
  });
});

describe("makeIsPlanDay (missed days)", () => {
  const changes = [active("2026-12-01"), paused("2026-12-04"), active("2026-12-10"), completed("2026-12-15")];
  const isPlanDay = makeIsPlanDay(activePeriods(changes, "2026-12-20"));

  it("only active days can be missed", () => {
    expect(isPlanDay("2026-12-02")).toBe(true);
    expect(isPlanDay("2026-12-12")).toBe(true);
  });

  it("paused days, finished days and days before the plan are never missed", () => {
    expect(isPlanDay("2026-12-04")).toBe(false); // paused that day
    expect(isPlanDay("2026-12-07")).toBe(false);
    expect(isPlanDay("2026-12-15")).toBe(false); // finished that day
    expect(isPlanDay("2026-12-18")).toBe(false);
    expect(isPlanDay("2026-11-30")).toBe(false);
  });
});

describe("resumeSchedule", () => {
  // Five 40-minute videos, 50 minutes a day (40 minutes of capacity): one video a day.
  const plan: ScheduleInput = {
    videos: ["a", "b", "c", "d", "e"].map((id) => ({ id, durationSec: 40 * 60 })),
    sections: [
      { key: "s1", name: "One", videoIds: ["a", "b"] },
      { key: "s2", name: "Two", videoIds: ["c", "d", "e"] },
    ],
    startDate: "2026-12-01",
    durationDays: 10,
    dailyMinutes: 50,
  };

  it("schedules only unfinished videos, from today, continuing the day numbers", () => {
    const result = resumeSchedule({
      schedule: plan,
      completedVideoIds: ["a", "b"],
      daysUsed: 2,
      today: "2026-12-20",
      maxDurationDays: 365,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const videos = result.schedule.days.flatMap((d) => d.items.map((i) => i.videoId));
    expect(videos).toEqual(["c", "d", "e"]);
    expect(result.schedule.days[0]).toMatchObject({ date: "2026-12-20", dayNumber: 3 });
    expect(result.durationDays).toBe(10);
    expect(result.extendedBy).toBe(0);
    expect(result.endDate).toBe("2026-12-22");
  });

  it("keeps the section quizzes of unfinished sections only", () => {
    const result = resumeSchedule({
      schedule: plan,
      completedVideoIds: ["a", "b"],
      daysUsed: 2,
      today: "2026-12-20",
      maxDurationDays: 365,
    });
    if (!result.ok) throw new Error("expected ok");
    expect(result.schedule.days.flatMap((d) => d.quizSectionKeys)).toEqual(["s2"]);
  });

  it("makes the plan longer, by exactly the days needed, when the rest no longer fits", () => {
    // 9 of 10 days used but only one video done: four videos need four days, one is left.
    const result = resumeSchedule({
      schedule: plan,
      completedVideoIds: ["a"],
      daysUsed: 9,
      today: "2026-12-20",
      maxDurationDays: 365,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.schedule.days.flatMap((d) => d.items.map((i) => i.videoId))).toEqual(["b", "c", "d", "e"]);
    expect(result.durationDays).toBe(9 + result.schedule.daysNeeded);
    expect(result.extendedBy).toBe(result.durationDays - 10);
    expect(result.extendedBy).toBeGreaterThan(0);
  });

  it("refuses rather than going past the longest allowed plan", () => {
    const result = resumeSchedule({
      schedule: plan,
      completedVideoIds: [],
      daysUsed: 10,
      today: "2026-12-20",
      maxDurationDays: 12,
    });
    expect(result.ok).toBe(false);
  });

  it("has nothing left to schedule when every video is done", () => {
    const result = resumeSchedule({
      schedule: plan,
      completedVideoIds: ["a", "b", "c", "d", "e"],
      daysUsed: 5,
      today: "2026-12-20",
      maxDurationDays: 365,
    });
    expect(result).toMatchObject({ ok: true, endDate: null, extendedBy: 0 });
  });
});
