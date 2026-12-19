import { describe, expect, it } from "vitest";
import { addDays, toLocalDate } from "@/lib/dates";
import { planDayText } from "../plans/plan-day";
import type { StatusChange } from "../plans/timeline";
import { buildStreaks, type StreakPlan } from "./streaks";

const active = (changedOn: string): StatusChange => ({ status: "active", changedOn });
const paused = (changedOn: string): StatusChange => ({ status: "paused", changedOn });
const finished = (changedOn: string): StatusChange => ({ status: "completed", changedOn });

/** December 2026: the 7th, 14th, 21st and 28th are Mondays. */
const dec = (day: number) => `2026-12-${String(day).padStart(2, "0")}`;
const range = (from: string, count: number) => Array.from({ length: count }, (_, i) => addDays(from, i));
const plan = (changes: StatusChange[], studiedDays: string[], extra: Partial<StreakPlan> = {}): StreakPlan => ({
  id: "a",
  changes,
  studiedDays,
  doneOn: null,
  ...extra,
});
const one = (p: StreakPlan, today: string) => buildStreaks([p], today).plans.get(p.id)!;
const states = (p: StreakPlan, today: string, from: string, count: number) =>
  range(from, count).map((day) => one(p, today).days.get(day));

describe("the example: 7 days studied, rest day, freeze", () => {
  const week = range(dec(7), 7);

  it("keeps the streak through the rest day and the freeze, then a skip breaks it", () => {
    const p = plan([active(dec(7))], week);
    expect(one(p, dec(14)).current).toBe(7);
    expect(one(p, dec(15)).current).toBe(8);
    expect(one(p, dec(16)).current).toBe(9);
    expect(one(p, dec(17))).toMatchObject({ current: 0, best: 9 });
    expect(states(p, dec(17), dec(13), 5)).toEqual(["studied", "rest", "freeze", "missed", "open"]);
  });

  it("pausing on days 10 and 11 gives Day 12 of the new total, with the streak from 0", () => {
    const p = plan([active(dec(7)), paused(dec(16)), active(dec(18))], week);
    expect(one(p, dec(18))).toMatchObject({ current: 0, best: 9, awayDays: 2 });
    expect(states(p, dec(18), dec(14), 5)).toEqual(["rest", "freeze", "paused", "paused", "open"]);
    expect(planDayText(dec(7), addDays(dec(7), 31), dec(18))).toBe("Day 12 of 32 · 20 days to go");
  });

  it("a new week brings a new rest day: starting on a Saturday, day 10 is a Monday", () => {
    const p = plan([active(dec(5))], range(dec(5), 7));
    expect(states(p, dec(15), dec(12), 4)).toEqual(["rest", "freeze", "rest", "open"]);
    expect(one(p, dec(15)).current).toBe(10);
  });
});

describe("rest days and freezes", () => {
  it("are used only when there is a streak to protect", () => {
    // Studied on the 10th; the missed days before it use nothing, so the 11th is the rest day.
    const p = plan([active(dec(7))], [dec(10)]);
    expect(states(p, dec(13), dec(7), 7)).toEqual(["missed", "missed", "missed", "studied", "rest", "freeze", "open"]);
  });

  it("a new student who never studies has no streak, and nothing before the first plan is missed", () => {
    const p = plan([active(dec(7))], []);
    expect(one(p, dec(7))).toMatchObject({ current: 0, best: 0 });
    expect(states(p, dec(9), dec(6), 4)).toEqual([undefined, "missed", "missed", "open"]);
    expect(one(p, dec(9))).toMatchObject({ current: 0, best: 0 });
  });

  it("week boundary: Sunday's and Monday's misses each get their own week's rest day", () => {
    const p = plan([active(dec(7))], range(dec(7), 6));
    expect(states(p, dec(16), dec(13), 4)).toEqual(["rest", "rest", "freeze", "open"]);
  });

  it("a freeze is refused 14 days after the last one, and allowed after 15", () => {
    // The 7th is week one's rest day and the 8th the first freeze; the 21st is a rest day.
    const studied = [dec(6), ...range(dec(9), 12)];
    const after14 = plan([active(dec(6))], studied);
    expect(states(after14, dec(23), dec(7), 2)).toEqual(["rest", "freeze"]);
    expect(states(after14, dec(23), dec(21), 3)).toEqual(["rest", "missed", "open"]);
    const after15 = plan([active(dec(6))], [...studied, dec(22)]);
    expect(states(after15, dec(24), dec(21), 4)).toEqual(["rest", "studied", "freeze", "open"]);
  });

  it("today is never missed before it ends", () => {
    const p = plan([active(dec(7))], [dec(7)]);
    expect(one(p, dec(8)).current).toBe(1);
    expect(one(p, dec(8)).days.get(dec(8))).toBe("open");
    expect(one(plan([active(dec(7))], [dec(7), dec(8)]), dec(8)).current).toBe(2);
  });
});

describe("pauses", () => {
  it("pausing and resuming on the same day changes nothing", () => {
    const p = plan([active(dec(7)), paused(dec(9)), active(dec(9))], range(dec(7), 4));
    expect(one(p, dec(10))).toMatchObject({ current: 4, awayDays: 0 });
  });

  it("an overnight pause does not break the streak, but its day still needs keeping", () => {
    const p = plan([active(dec(7)), paused(dec(9)), active(dec(10))], [dec(7), dec(8)]);
    expect(states(p, dec(10), dec(7), 4)).toEqual(["studied", "studied", "rest", "open"]);
    expect(one(p, dec(10))).toMatchObject({ current: 3, awayDays: 0 });
  });

  it("pausing every night cannot hide a third miss in one week", () => {
    const nightly = [8, 9, 10].flatMap((d) => [paused(dec(d)), active(dec(d + 1))]);
    const p = plan([active(dec(7)), ...nightly], [dec(7)]);
    expect(states(p, dec(11), dec(8), 3)).toEqual(["rest", "freeze", "missed"]);
    expect(one(p, dec(11)).current).toBe(0);
  });

  it("one whole paused day breaks it, without using the rest day or the freeze", () => {
    const p = plan([active(dec(7)), paused(dec(8)), active(dec(10))], [dec(7), dec(8), dec(10)]);
    // Studied before pausing on the 8th, so one day away.
    expect(one(p, dec(10))).toMatchObject({ current: 1, best: 2, awayDays: 1 });
    expect(states(p, dec(13), dec(9), 5)).toEqual(["paused", "studied", "rest", "freeze", "open"]);
  });

  it("a plan still paused keeps its streak until a whole day has passed", () => {
    const p = plan([active(dec(7)), paused(dec(9))], range(dec(7), 3));
    expect(one(p, dec(10)).current).toBe(3);
    expect(one(p, dec(11)).current).toBe(0);
    expect(one(p, dec(11)).days.get(dec(11))).toBe("paused");
  });

  it("the days away are reported only on the day of the resume", () => {
    const p = plan([active(dec(7)), paused(dec(8)), active(dec(12))], [dec(7)]);
    expect(one(p, dec(12)).awayDays).toBe(4);
    expect(one(p, dec(13)).awayDays).toBe(0);
  });

  it("a resume dated before its pause (timezone changed) counts as the same day", () => {
    const p = plan([active(dec(7)), paused(dec(9)), active(dec(8))], range(dec(7), 3));
    expect(one(p, dec(10))).toMatchObject({ current: 3, awayDays: 0 });
  });
});

describe("several plans", () => {
  it("switching plans: each has its own streak, and the totals cover both", () => {
    const a = plan([active(dec(7)), paused(dec(10))], range(dec(7), 4));
    const b = plan([active(dec(10))], [dec(10), dec(11), dec(12)], { id: "b" });
    const result = buildStreaks([a, b], dec(12));
    expect(result.plans.get("a")).toMatchObject({ current: 0, best: 4 });
    expect(result.plans.get("b")).toMatchObject({ current: 3, best: 3 });
    // The 10th was studied in both plans but is one day.
    expect(result).toMatchObject({ bestStreak: 4, totalDaysStudied: 6 });
  });

  it("the weekly rest day is shared: one used in the first plan is gone for the second", () => {
    const a = plan([active(dec(7)), paused(dec(9))], [dec(7), dec(9)]); // rest on Tuesday 8
    const b = plan([active(dec(9))], [dec(9)], { id: "b" }); // misses Thursday 10 and Friday 11
    const days = buildStreaks([a, b], dec(12)).plans.get("b")!.days;
    expect(days.get(dec(10))).toBe("freeze");
    expect(days.get(dec(11))).toBe("missed");
  });

  it("one rest day covers the same date for two plans", () => {
    // The student switches from B to A overnight, so both were running on the 9th.
    const a = plan([active(dec(7)), paused(dec(8)), active(dec(9))], [dec(7), dec(8), dec(10)]);
    const b = plan([active(dec(8)), paused(dec(9)), active(dec(10))], [dec(8)], { id: "b" });
    const result = buildStreaks([a, b], dec(11));
    expect(result.plans.get("a")!.days.get(dec(9))).toBe("rest");
    expect(result.plans.get("b")!.days.get(dec(9))).toBe("rest");
    expect(result.plans.get("a")!.current).toBe(4);
    expect(result.plans.get("b")!.days.get(dec(10))).toBe("freeze");
  });

  it("is all zeros with no plans", () => {
    expect(buildStreaks([], dec(7))).toMatchObject({ bestStreak: 0, totalDaysStudied: 0 });
  });
});

describe("finishing", () => {
  it("days after the last video are not missed, even before the plan is marked finished", () => {
    const p = plan([active(dec(7))], range(dec(7), 3), { doneOn: dec(9) });
    expect(one(p, dec(20)).current).toBe(3);
    expect(one(p, dec(20)).days.get(dec(12))).toBeUndefined();
  });

  it("a later pause does not break a streak that is complete", () => {
    const p = plan([active(dec(7)), paused(dec(10)), active(dec(14))], range(dec(7), 3), { doneOn: dec(9) });
    expect(one(p, dec(14))).toMatchObject({ current: 3, awayDays: 0 });
  });

  it("the day a plan is finished early, and later days, are not missed", () => {
    const p = plan([active(dec(7)), finished(dec(9))], range(dec(7), 2));
    expect(one(p, dec(20)).current).toBe(2);
    expect(one(p, dec(20)).days.get(dec(9))).toBeUndefined();
  });

  it("finishing a paused plan ends the pause", () => {
    const p = plan([active(dec(7)), paused(dec(8)), finished(dec(11))], [dec(7)]);
    expect(states(p, dec(20), dec(7), 6)).toEqual(["studied", "paused", "paused", "paused", undefined, undefined]);
  });
});

describe("timezone edges", () => {
  const local = (zone: string, times: string[]) => times.map((t) => toLocalDate(t, zone));

  it("late night: two videos either side of midnight are two days for the student", () => {
    const times = ["2026-12-08T18:20:00Z", "2026-12-08T18:40:00Z"]; // 23:50 and 00:10 in Kolkata
    const kolkata = local("Asia/Kolkata", times);
    expect(one(plan([active(kolkata[0])], kolkata), kolkata[1]).current).toBe(2);
    expect(new Set(local("UTC", times)).size).toBe(1);
  });

  it("runs across a month and a year boundary", () => {
    expect(one(plan([active(dec(30))], range(dec(30), 4)), "2027-01-02").current).toBe(4);
  });

  it("the 23 and 25 hour days of a daylight saving change are one day each", () => {
    // New York: clocks go forward on 8 March 2026 and back on 1 November 2026, both Sundays.
    const spring = local("America/New_York", ["2026-03-08T04:30:00Z", "2026-03-08T05:30:00Z", "2026-03-09T04:30:00Z"]);
    expect(spring).toEqual(["2026-03-07", "2026-03-08", "2026-03-09"]);
    expect(one(plan([active(spring[0])], spring), spring[2]).current).toBe(3);
    const autumn = local("America/New_York", ["2026-11-01T03:30:00Z", "2026-11-02T04:30:00Z", "2026-11-02T05:30:00Z"]);
    expect(autumn).toEqual(["2026-10-31", "2026-11-01", "2026-11-02"]);
    expect(one(plan([active(autumn[0])], autumn), autumn[2]).current).toBe(3);
  });
});
