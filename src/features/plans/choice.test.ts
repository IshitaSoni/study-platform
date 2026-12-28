import { describe, expect, it } from "vitest";
import { buildPlan, previewData, selectionTotals } from "./build-plan";
import { choiceOf, clearAll, latestOnly, sameChoice, selectAll, toggleSection } from "./choice";
import { sectionsFromStarts } from "./sections";

describe("ticking sections", () => {
  it("includes and leaves out sections, keeping the list sorted", () => {
    let skipped: number[] = [];
    for (const i of [3, 0, 4, 1, 2]) skipped = toggleSection(skipped, i, false, 5);
    expect(skipped).toEqual([0, 1, 2, 3, 4]);
    skipped = toggleSection(skipped, 2, true, 5);
    expect(skipped).toEqual([0, 1, 3, 4]);
  });

  it("five quick clicks in a row each count: none is lost", () => {
    // Each click works on the result of the previous one, in the browser, with no waiting.
    const clicks = [0, 1, 2, 3, 4];
    const skipped = clicks.reduce((s, i) => toggleSection(s, i, false, 6), [] as number[]);
    expect(skipped).toEqual([0, 1, 2, 3, 4]);
  });

  it("ignores an index outside the list", () => {
    expect(toggleSection([1], 7, false, 3)).toEqual([1]);
    expect(toggleSection([1], -1, false, 3)).toEqual([1]);
  });

  it("selects all and clears all", () => {
    expect(selectAll()).toEqual([]);
    expect(clearAll(4)).toEqual([0, 1, 2, 3]);
  });

  it("compares choices", () => {
    const a = choiceOf({ skipped: [2, 0], durationDays: 30, dailyMinutes: 60 });
    expect(a.skipped).toEqual([0, 2]);
    expect(sameChoice(a, { skipped: [0, 2], durationDays: 30, dailyMinutes: 60 })).toBe(true);
    expect(sameChoice(a, { skipped: [0], durationDays: 30, dailyMinutes: 60 })).toBe(false);
    expect(sameChoice(a, { skipped: [0, 2], durationDays: 31, dailyMinutes: 60 })).toBe(false);
  });
});

describe("only the newest server reply is shown", () => {
  it("drops a slow older reply that arrives after a newer one", () => {
    const guard = latestOnly();
    const first = guard.start();
    const second = guard.start();
    expect(guard.isLatest(second)).toBe(true);
    expect(guard.isLatest(first)).toBe(false);
  });
});

describe("selectionTotals matches what the server builds", () => {
  const lengths = [900, 1500, 600, 2400, 1200, 300, 1800, 2700, 600, 1500, 900, 3600];
  const videos = lengths.map((durationSec, i) => ({ id: `v${i}`, title: `T${i}`, durationSec }));
  const sections = [
    { name: "A", videoIds: ["v0", "v1", "v2"] },
    { name: "B", videoIds: ["v3", "v4"] },
    { name: "C", videoIds: ["v5", "v6", "v7"] },
    { name: "D", videoIds: ["v8", "v9", "v10", "v11"] },
  ];
  const videoSeconds = sections.map((s) => ({ videoSeconds: s.videoIds.map((id) => videos.find((v) => v.id === id)!.durationSec) }));

  it.each([
    [[], 30, 60],
    [[], 3, 30],
    [[1], 3, 30],
    [[0, 2], 2, 45],
    [[3], 1, 10],
    [[0, 1, 2], 4, 60],
  ])("skipped %j, %i days at %i min", (skipped, durationDays, dailyMinutes) => {
    const server = previewData(
      (buildPlan({ videos, sections, skipped, startDate: "2027-01-04", durationDays, dailyMinutes }) as { ok: true; plan: Parameters<typeof previewData>[0] }).plan,
    );
    const browser = selectionTotals({ sections: videoSeconds, skipped, durationDays, dailyMinutes });
    expect(browser.fits).toBe(server.fits);
    expect(browser.daysNeeded).toBe(server.daysNeeded);
    expect(browser.totalSeconds).toBe(server.totalSeconds);
    expect(browser.options).toEqual(server.options);
  });

  it("has no total and no 'fits' when every section is left out", () => {
    const totals = selectionTotals({ sections: videoSeconds, skipped: [0, 1, 2, 3], durationDays: 30, dailyMinutes: 60 });
    expect(totals).toMatchObject({ sectionCount: 0, videoCount: 0, fits: null, options: null });
  });
});

describe("no section shows twice", () => {
  const vids = ["a", "b", "c", "d"].map((id) => ({ id, durationSec: 600 }));

  it("refuses two sections with the same name, so the retry asks for different names", () => {
    const result = sectionsFromStarts(vids, [
      { name: "Vectors and Basic Mathematics", firstVideo: 1 },
      { name: "vectors and basic mathematics ", firstVideo: 3 },
    ]);
    expect(result).toEqual({ ok: false, reason: "every section needs a different name" });
  });

  it("does not join a name with itself when sections are merged onto one quiz day", () => {
    const videos = vids.map((v) => ({ ...v, title: v.id }));
    const built = buildPlan({
      videos,
      sections: [
        { name: "Same", videoIds: ["a", "b"] },
        { name: "Same", videoIds: ["c", "d"] },
      ],
      skipped: [],
      startDate: "2027-01-04",
      durationDays: 5,
      dailyMinutes: 600,
    });
    expect(built.ok && built.plan.sections.map((s) => s.name)).toEqual(["Same"]);
  });
});
