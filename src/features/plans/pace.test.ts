import { describe, expect, it } from "vitest";
import { buildPlan, previewData } from "./build-plan";
import { daysForTime, paceCards, paceFits, paceFromDays, paceFromTime, paceLine, parseDays, timeForDays } from "./pace";
import { choiceOf } from "./choice";
import { daysNeededFor } from "./scheduler";

const M = 60;
function playlist(name: string, minutes: number[]) {
  const videos = minutes.map((m, i) => ({ id: `${name}${i}`, title: `${name} ${i}`, durationSec: Math.round(m * M) }));
  const size = Math.ceil(videos.length / 4);
  const sections = Array.from({ length: Math.ceil(videos.length / size) }, (_, s) => ({
    name: `${name} part ${s + 1}`,
    videoIds: videos.slice(s * size, s * size + size).map((v) => v.id),
  }));
  return { name, videos, sections, lengths: videos.map((v) => v.durationSec) };
}

const playlists = [
  playlist("lectures", Array.from({ length: 100 }, (_, i) => 62 + ((i * 37) % 63))),
  playlist("clips", Array.from({ length: 128 }, (_, i) => 6 + (i % 7))),
  playlist("mixed", Array.from({ length: 60 }, (_, i) => [8, 25, 47, 90, 15, 180][i % 6])),
  playlist("few-long", [240, 30, 300, 45, 200]),
];

function fits(p: (typeof playlists)[number], durationDays: number, dailyMinutes: number) {
  const built = buildPlan({ videos: p.videos, sections: p.sections, skipped: [], startDate: "2027-01-04", durationDays, dailyMinutes });
  if (!built.ok) throw new Error(built.reason);
  return previewData(built.plan).fits;
}

describe("typing a time a day gives days that fit", () => {
  for (const p of playlists) {
    for (const minutes of [30, 60, 90, 135, 240]) {
      it(`${p.name} at ${minutes} min`, () => {
        const days = daysForTime(p.lengths, minutes);
        if (!days.ok) {
          expect(daysNeededFor(p.lengths, minutes)).toBeGreaterThan(365);
          return;
        }
        expect(fits(p, days.value, minutes)).toBe(true);
        if (days.value > 1) expect(fits(p, days.value - 1, minutes)).toBe(false);
      });
    }
  }
});

describe("typing days gives a time a day that fits", () => {
  for (const p of playlists) {
    for (const days of [3, 10, 30, 60, 120, 365]) {
      it(`${p.name} in ${days} days`, () => {
        const time = timeForDays(p.lengths, days);
        if (!time.ok) {
          expect(daysNeededFor(p.lengths, 600)).toBeGreaterThan(days);
          expect(time.message).toContain("Even 10 h a day is not enough");
          return;
        }
        expect(time.value % 5).toBe(0);
        expect(fits(p, days, time.value)).toBe(true);
        // The least such time: 5 minutes less does not fit (unless already at the 10-minute minimum).
        if (time.value > 10) expect(fits(p, days, time.value - 5)).toBe(false);
      });
    }
  }
});

describe("round trips never give a plan that does not fit", () => {
  for (const p of playlists) {
    for (const start of [25, 45, 60, 95, 135, 200, 480]) {
      it(`${p.name}: ${start} min -> days -> time -> days`, () => {
        const days = daysForTime(p.lengths, start);
        if (!days.ok) return;
        const time = timeForDays(p.lengths, days.value);
        expect(time.ok).toBe(true);
        if (!time.ok) return;
        // The time found never needs more than the time typed (rounded up to 5 minutes).
        expect(time.value).toBeLessThanOrEqual(Math.max(10, Math.ceil(start / 5) * 5));
        expect(fits(p, days.value, time.value)).toBe(true);
        const again = daysForTime(p.lengths, time.value);
        expect(again.ok && again.value).toBeLessThanOrEqual(days.value);
        if (again.ok) expect(fits(p, again.value, time.value)).toBe(true);
      });
    }
  }
});

describe("messages and the plain line", () => {
  it("refuses days out of range", () => {
    expect(parseDays("0")).toEqual({ ok: false, message: "Choose between 1 and 365 days." });
    expect(parseDays("366")).toEqual({ ok: false, message: "Choose between 1 and 365 days." });
    expect(parseDays("")).toEqual({ ok: false, message: "Enter a whole number of days, from 1 to 365." });
    expect(parseDays("2.5")).toEqual({ ok: false, message: "Enter a whole number of days, from 1 to 365." });
    expect(parseDays(" 44 ")).toEqual({ ok: true, value: 44 });
    expect(timeForDays([600], 0)).toEqual({ ok: false, message: "Choose between 1 and 365 days." });
  });

  it("says when a time a day would take over a year", () => {
    const long = Array.from({ length: 300 }, () => 100 * M);
    const result = daysForTime(long, 10);
    expect(result).toEqual({ ok: false, message: "At 10 min a day this plan takes more than 365 days. Add more time a day." });
  });

  it("writes the line with the days, the finishing date and the buffer", () => {
    // 12 videos of 30 min at 1 h a day (48 min usable): one a day, days 1-6 and 8-13 (day 7 for catch-up).
    const lengths = Array.from({ length: 12 }, () => 30 * M);
    expect(paceLine(lengths, 60, "2027-01-04")).toBe(
      "At 1 h a day this plan takes 13 days, finishing on Sat 16 Jan, including a catch-up day every 7th day and a 20% buffer.",
    );
    expect(paceLine(lengths, 135, "2027-01-04")).toContain("At 2 h 15 min a day");
  });
});

describe("the two cards", () => {
  for (const p of playlists) {
    for (const original of [
      { durationDays: 30, dailyMinutes: 90 },
      { durationDays: 10, dailyMinutes: 60 },
      { durationDays: 60, dailyMinutes: 30 },
      { durationDays: 3, dailyMinutes: 240 },
    ]) {
      it(`${p.name}: ${original.durationDays} days at ${original.dailyMinutes} min`, () => {
        const cards = paceCards(p.lengths, original);
        expect(cards.fits).toBe(fits(p, original.durationDays, original.dailyMinutes));
        if (cards.fits) return expect([cards.keepDays, cards.keepTime]).toEqual([null, null]);
        if (cards.keepDays) {
          expect(cards.keepDays.durationDays).toBe(original.durationDays);
          expect(fits(p, cards.keepDays.durationDays, cards.keepDays.dailyMinutes)).toBe(true);
        }
        if (cards.keepTime) {
          expect(cards.keepTime.dailyMinutes).toBe(original.dailyMinutes);
          expect(fits(p, cards.keepTime.durationDays, cards.keepTime.dailyMinutes)).toBe(true);
        }
      });
    }
  }

  it("leaves out a card that cannot fit", () => {
    const huge = Array.from({ length: 300 }, () => 10 * 60 * M);
    expect(paceCards(huge, { durationDays: 5, dailyMinutes: 10 })).toEqual({ fits: false, keepDays: null, keepTime: null });
  });
});

describe("typing in the editor", () => {
  const p = playlists[0];

  it("typing days keeps the days and updates the time", () => {
    const result = paceFromDays(p.lengths, "45");
    expect(result.ok && result.value.durationDays).toBe(45);
    expect(result.ok && paceFits(p.lengths, result.value)).toBe(true);
    expect(result.ok && fits(p, 45, result.value.dailyMinutes)).toBe(true);
  });

  it("typing a time keeps the time and updates the days", () => {
    const result = paceFromTime(p.lengths, "2", "40");
    expect(result.ok && result.value.dailyMinutes).toBe(160);
    expect(result.ok && fits(p, result.value.durationDays, 160)).toBe(true);
  });

  it("refuses values out of range with a message", () => {
    expect(paceFromDays(p.lengths, "0")).toEqual({ ok: false, message: "Choose between 1 and 365 days." });
    expect(paceFromTime(p.lengths, "0", "0")).toEqual({ ok: false, message: "Enter your study time a day, at least 10 min." });
    expect(paceFromTime(p.lengths, "11", "0")).toEqual({ ok: false, message: "Choose 10 h a day or less." });
  });

  it("alternating fields never ends in a plan that does not fit", () => {
    let pace = { durationDays: 30, dailyMinutes: 90 };
    for (const step of ["t:2:40", "d:45", "t:1:15", "d:200", "t:4:0", "d:20"]) {
      const [kind, a, b] = step.split(":");
      const next = kind === "d" ? paceFromDays(p.lengths, a) : paceFromTime(p.lengths, a, b);
      if (!next.ok) continue;
      pace = next.value;
      expect(fits(p, pace.durationDays, pace.dailyMinutes)).toBe(true);
    }
  });
});

describe("reset to the original numbers", () => {
  it("brings back the original days and time and keeps the chosen sections", () => {
    const original = { durationDays: 30, dailyMinutes: 90 };
    const edited = choiceOf({ skipped: [2], durationDays: 45, dailyMinutes: 160 });
    const reset = { ...edited, ...original };
    expect(reset).toEqual({ skipped: [2], durationDays: 30, dailyMinutes: 90 });
  });
});
