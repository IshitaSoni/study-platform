import { describe, expect, it } from "vitest";
import { buildPlan, previewData, selectionTotals } from "./build-plan";
import { daysNeeded, linkEstimate, linkPlanDefaults } from "./estimate";

/**
 * The suggested duration and both quick fixes must give a plan that fits when the server
 * builds it. Several playlist shapes (short clips, long lectures, mixed) and daily times.
 */

const M = 60;
function playlist(name: string, minutes: number[]) {
  const videos = minutes.map((m, i) => ({ id: `${name}${i}`, title: `${name} ${i}`, durationSec: Math.round(m * M) }));
  const size = Math.ceil(videos.length / 4);
  const sections = Array.from({ length: Math.ceil(videos.length / size) }, (_, s) => ({
    name: `${name} part ${s + 1}`,
    videoIds: videos.slice(s * size, s * size + size).map((v) => v.id),
  }));
  return { name, videos, sections };
}

const playlists = [
  // Like the IIT-JEE case: 100 lectures, about 156 h, every one longer than an hour.
  playlist("lectures", Array.from({ length: 100 }, (_, i) => 62 + ((i * 37) % 63))),
  playlist("clips", Array.from({ length: 128 }, (_, i) => 6 + (i % 7))),
  playlist("mixed", Array.from({ length: 60 }, (_, i) => [8, 25, 47, 90, 15, 180][i % 6])),
  playlist("few-long", [240, 30, 300, 45, 200]),
];
const dailyTimes = [30, 60, 90, 240];

function build(p: ReturnType<typeof playlist>, durationDays: number, dailyMinutes: number, skipped: number[] = []) {
  const built = buildPlan({ videos: p.videos, sections: p.sections, skipped, startDate: "2027-01-04", durationDays, dailyMinutes });
  if (!built.ok) throw new Error(built.reason);
  return previewData(built.plan);
}

describe("the suggested duration fits", () => {
  for (const p of playlists) {
    for (const minutes of dailyTimes) {
      const lengths = p.videos.map((v) => v.durationSec);
      const suggested = daysNeeded(lengths, minutes);
      it(`${p.name} at ${minutes} min a day`, () => {
        if (suggested === null) {
          // Over a year: the live line says so instead of suggesting a number.
          expect(linkEstimate({ videoCount: p.videos.length, totalSec: 0, videoSeconds: lengths, durationDays: "365", dailyMinutes: minutes }).warning).toContain("Even 365 days");
          return;
        }
        const preview = build(p, suggested, minutes);
        expect(preview.fits).toBe(true);
        expect(preview.daysNeeded).toBe(suggested);
        // One day fewer does not fit, so the suggestion is not padded.
        if (suggested > 1) expect(build(p, suggested - 1, minutes).fits).toBe(false);
      });
    }
  }

  it.each(playlists.map((p) => [p.name, p] as const))("the link card's starting values fit for %s", (_name, p) => {
    const defaults = linkPlanDefaults(p.videos.map((v) => v.durationSec));
    expect(defaults.fits).toBe(true);
    expect(build(p, Number(defaults.durationDays), defaults.dailyMinutes).fits).toBe(true);
  });
});

describe("both quick fixes give a plan that fits", () => {
  for (const p of playlists) {
    for (const minutes of dailyTimes) {
      it(`${p.name} at ${minutes} min a day, given too few days`, () => {
        const lengths = p.videos.map((v) => v.durationSec);
        const needed = daysNeeded(lengths, minutes) ?? 400;
        const tooFew = Math.max(1, Math.min(365, Math.floor(needed / 2)));
        const preview = build(p, tooFew, minutes);
        if (preview.fits) return; // short enough that even half fits
        const options = preview.options!;
        expect(options.extendToDays !== null || options.dailyMinutes !== null).toBe(true);
        if (options.extendToDays !== null) expect(build(p, options.extendToDays, minutes).fits).toBe(true);
        if (options.dailyMinutes !== null) expect(build(p, tooFew, options.dailyMinutes).fits).toBe(true);

        // The browser's totals offer the same fixes.
        const browser = selectionTotals({
          sections: p.sections.map((s) => ({ videoSeconds: s.videoIds.map((id) => p.videos.find((v) => v.id === id)!.durationSec) })),
          skipped: [],
          durationDays: tooFew,
          dailyMinutes: minutes,
        });
        expect(browser.options).toEqual(options);
      });
    }
  }
});

describe("the reported case", () => {
  it("live line, suggested duration and planner agree for 100 long lectures at 1 h a day", () => {
    const p = playlists[0];
    const lengths = p.videos.map((v) => v.durationSec);
    const suggested = daysNeeded(lengths, 60)!;
    const line = linkEstimate({ videoCount: 100, totalSec: 0, videoSeconds: lengths, durationDays: String(suggested), dailyMinutes: 60 });
    expect(line.warning).toBeNull();
    expect(build(p, suggested, 60)).toMatchObject({ fits: true, daysNeeded: suggested });
  });
});
