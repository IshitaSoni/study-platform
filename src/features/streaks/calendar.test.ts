import { describe, expect, it } from "vitest";
import { monthCells, monthRange, pickMonth, shiftMonth, weekdayNumber } from "./calendar";
import type { DayState } from "./streaks";

const days = new Map<string, DayState>([
  ["2026-11-30", "studied"],
  ["2026-12-01", "rest"],
  ["2026-12-02", "freeze"],
  ["2026-12-03", "missed"],
  ["2026-12-04", "paused"],
  ["2026-12-05", "open"],
]);

describe("monthCells", () => {
  it("gives every day a status, with upcoming days up to the planned end", () => {
    const cells = monthCells(days, "2026-12", "2026-12-05", "2026-12-07");
    expect(cells).toHaveLength(31);
    expect(cells.slice(0, 8).map((c) => c.status)).toEqual([
      "rest", "freeze", "missed", "paused", "today", "upcoming", "upcoming", "none",
    ]);
    expect(cells.filter((c) => c.isToday).map((c) => c.day)).toEqual(["2026-12-05"]);
  });

  it("keeps today's own mark when it is studied, and shows nothing ahead of a plan that is not active", () => {
    const cells = monthCells(new Map([["2026-12-05", "studied"]]), "2026-12", "2026-12-05", null);
    expect(cells[4]).toEqual({ day: "2026-12-05", status: "studied", isToday: true });
    expect(cells[5].status).toBe("none");
  });
});

describe("months", () => {
  const range = monthRange(days, "2026-12-05", "2027-01-10");

  it("covers the plan's first day to its planned end", () => {
    expect(range).toEqual({ first: "2026-11", last: "2027-01" });
    expect(monthRange(days, "2027-03-01", null)).toEqual({ first: "2026-11", last: "2026-12" });
    expect(monthRange(new Map(), "2026-12-05", null)).toEqual({ first: "2026-12", last: "2026-12" });
  });

  it("uses a valid month from the address, else this month, always in range", () => {
    expect(pickMonth("2026-11", range, "2026-12-05")).toBe("2026-11");
    expect(pickMonth("2020-01", range, "2026-12-05")).toBe("2026-11");
    expect(pickMonth("2030-01", range, "2026-12-05")).toBe("2027-01");
    for (const bad of [undefined, "2026-13", "x", ["2026-11"]]) {
      expect(pickMonth(bad, range, "2026-12-05")).toBe("2026-12");
    }
  });

  it("moves across a year, and numbers weekdays from Monday", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
    expect([weekdayNumber("2026-12-07"), weekdayNumber("2026-12-13")]).toEqual([1, 7]);
  });
});
