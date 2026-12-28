import { describe, expect, it } from "vitest";
import { buildPlan, planRows, previewData, targetSectionCount, type BuildPlanInput } from "./build-plan";

const MIN = 60;

// Capacity is 48 minutes a day at 60 daily minutes.
function video(id: string, minutes: number) {
  return { id, title: `Title ${id}`, durationSec: minutes * MIN };
}

function input(overrides: Partial<BuildPlanInput> = {}): BuildPlanInput {
  const videos = [video("a", 40), video("b", 40), video("c", 40), video("d", 40)];
  return {
    videos,
    sections: [
      { name: "One", videoIds: ["a", "b"] },
      { name: "Two", videoIds: ["c", "d"] },
    ],
    skipped: [],
    startDate: "2026-12-07",
    durationDays: 10,
    dailyMinutes: 60,
    ...overrides,
  };
}

function built(overrides: Partial<BuildPlanInput> = {}) {
  const result = buildPlan(input(overrides));
  if (!result.ok) throw new Error(result.reason);
  return result.plan;
}

const counter = () => {
  let n = 0;
  return () => `id-${++n}`;
};

describe("buildPlan", () => {
  it("schedules every video and puts a quiz at each section end", () => {
    const plan = built();
    expect(plan.sections.map((s) => s.name)).toEqual(["One", "Two"]);
    const quizzes = plan.schedule.days.flatMap((d) => d.quizSectionKeys);
    expect(quizzes).toEqual(["s0", "s1"]);
    expect(plan.schedule.fits).toBe(true);
  });

  it("merges short sections that end on the same day, so a day never has two quizzes", () => {
    // Four 10-minute videos in three one-video sections all land on day 1.
    const plan = built({
      videos: [video("a", 10), video("b", 10), video("c", 10), video("d", 10)],
      sections: [
        { name: "Alpha", videoIds: ["a"] },
        { name: "Beta", videoIds: ["b"] },
        { name: "Gamma", videoIds: ["c", "d"] },
      ],
    });
    expect(plan.sections).toHaveLength(1);
    expect(plan.sections[0].name).toBe("Alpha & Beta & Gamma");
    expect(plan.sections[0].videoIds).toEqual(["a", "b", "c", "d"]);
    expect(plan.sections[0].from).toEqual([0, 1, 2]);
    for (const day of plan.schedule.days) expect(day.quizSectionKeys.length).toBeLessThanOrEqual(1);
  });

  it("merges only neighbours that share a day", () => {
    const plan = built({
      videos: [video("a", 10), video("b", 10), video("c", 40), video("d", 40)],
      sections: [
        { name: "Alpha", videoIds: ["a"] },
        { name: "Beta", videoIds: ["b"] },
        { name: "Gamma", videoIds: ["c"] },
        { name: "Delta", videoIds: ["d"] },
      ],
    });
    expect(plan.sections.map((s) => s.name)).toEqual(["Alpha & Beta", "Gamma", "Delta"]);
  });

  it("keeps merged names within 80 characters", () => {
    const long = "x".repeat(60);
    const plan = built({
      videos: [video("a", 10), video("b", 10)],
      sections: [
        { name: long, videoIds: ["a"] },
        { name: long, videoIds: ["b"] },
      ],
    });
    expect(plan.sections[0].name.length).toBeLessThanOrEqual(80);
  });

  it("does not change where videos fall when sections are merged", () => {
    const merged = built({
      videos: [video("a", 10), video("b", 10)],
      sections: [
        { name: "A", videoIds: ["a"] },
        { name: "B", videoIds: ["b"] },
      ],
    });
    expect(merged.schedule.days.map((d) => d.items.map((i) => i.videoId))).toEqual([["a", "b"]]);
  });

  it("leaves skipped sections out of the plan and the schedule", () => {
    const plan = built({ skipped: [0] });
    expect(plan.sections.map((s) => s.name)).toEqual(["Two"]);
    expect(plan.videos.map((v) => v.id)).toEqual(["c", "d"]);
    expect(plan.schedule.totalSeconds).toBe(80 * MIN);
  });

  it("refuses to leave out every section or an unknown one", () => {
    expect(buildPlan(input({ skipped: [0, 1] })).ok).toBe(false);
    expect(buildPlan(input({ skipped: [5] })).ok).toBe(false);
    expect(buildPlan(input({ skipped: [-1] })).ok).toBe(false);
  });

  it("rejects sections that do not match the playlist", () => {
    const result = buildPlan(input({ sections: [{ name: "Only", videoIds: ["a", "b", "c"] }] }));
    expect(result.ok).toBe(false);
  });

  it("reports a shortfall instead of dropping videos", () => {
    const plan = built({ durationDays: 2 });
    expect(plan.schedule.fits).toBe(false);
    expect(plan.schedule.days.flatMap((d) => d.items).map((i) => i.videoId)).toEqual(["a", "b", "c", "d"]);
  });
});

describe("previewData", () => {
  it("offers the options that would make a short plan fit", () => {
    const preview = previewData(built({ durationDays: 2 }));
    expect(preview.fits).toBe(false);
    expect(preview.daysNeeded).toBe(4);
    expect(preview.options?.extendToDays).toBe(4);
    expect(preview.options?.dailyMinutes).toBeGreaterThan(60);
  });

  it("applies the extension it offers", () => {
    const preview = previewData(built({ durationDays: 2 }));
    const extended = built({ durationDays: preview.options!.extendToDays! });
    expect(extended.schedule.fits).toBe(true);
  });

  it("applies the daily time it offers", () => {
    const preview = previewData(built({ durationDays: 2 }));
    const faster = built({ durationDays: 2, dailyMinutes: preview.options!.dailyMinutes! });
    expect(faster.schedule.fits).toBe(true);
  });

  it("does not offer a duration over 365 days or time over 600 minutes", () => {
    const videos = Array.from({ length: 400 }, (_, i) => video(`v${i}`, 45));
    const plan = built({
      videos,
      sections: [{ name: "All", videoIds: videos.map((v) => v.id) }],
      durationDays: 5,
      dailyMinutes: 10,
    });
    const preview = previewData(plan);
    expect(preview.options?.extendToDays).toBeNull();
    expect(preview.options?.dailyMinutes).toBeNull();
    // Tries every duration and daily time up to the limits on 400 videos: slow by design.
  }, 30_000);

  it("has no options when the plan fits, and names the video titles", () => {
    const preview = previewData(built());
    expect(preview.options).toBeNull();
    expect(preview.days[0].items[0].title).toBe("Title a");
    expect(preview.endDate).toBe(preview.days[preview.days.length - 1].date);
    expect(preview.sections[0]).toMatchObject({ name: "One", videoCount: 2, quizDay: 2 });
  });
});

describe("planRows", () => {
  it("has one row per day with unique dates and at most one quiz a day", () => {
    const rows = planRows(built({ durationDays: 14 }), counter());
    const dates = rows.dayGoals.map((d) => d.goal_date);
    expect(new Set(dates).size).toBe(dates.length);
    expect(rows.dayGoals.filter((d) => d.quiz_section_id !== null)).toHaveLength(rows.sections.length);
  });

  it("numbers sections and their videos from zero, in order", () => {
    const rows = planRows(built(), counter());
    expect(rows.sections.map((s) => [s.name, s.position])).toEqual([
      ["One", 0],
      ["Two", 1],
    ]);
    expect(rows.sectionVideos.map((v) => [v.video, v.position])).toEqual([
      ["a", 0],
      ["b", 1],
      ["c", 0],
      ["d", 1],
    ]);
  });

  it("points each quiz at the section that ends that day", () => {
    const rows = planRows(built(), counter());
    const second = rows.sections[1].id;
    const quizDay = rows.dayGoals.find((d) => d.quiz_section_id === second);
    expect(quizDay?.goal_date).toBe("2026-12-10"); // 40-minute videos, 48-minute days: one video a day
  });

  it("marks buffer days and gives them no videos", () => {
    const rows = planRows(built({ durationDays: 14, videos: Array.from({ length: 8 }, (_, i) => video(`v${i}`, 45)), sections: [{ name: "All", videoIds: Array.from({ length: 8 }, (_, i) => `v${i}`) }] }), counter());
    const buffers = rows.dayGoals.filter((d) => d.is_buffer_day);
    expect(buffers.length).toBeGreaterThan(0);
    for (const buffer of buffers) {
      expect(rows.dayGoalVideos.some((v) => v.day_goal_id === buffer.id)).toBe(false);
    }
  });

  it("records time segments only for a video split across days, and they join up", () => {
    // A 100-minute video with a 48-minute daily capacity needs three days.
    const long = [video("long", 100)];
    const rows = planRows(built({ videos: long, sections: [{ name: "Only", videoIds: ["long"] }] }), counter());
    const parts = rows.dayGoalVideos.filter((v) => v.video === "long");
    expect(parts).toHaveLength(3);
    expect(parts[0].start_seconds).toBe(0);
    for (let i = 1; i < parts.length; i++) expect(parts[i].start_seconds).toBe(parts[i - 1].end_seconds);
    expect(parts[parts.length - 1].end_seconds).toBe(100 * MIN);
    for (const part of parts) expect(part.end_seconds!).toBeGreaterThan(part.start_seconds!);
  });

  it("leaves segments empty for videos watched whole", () => {
    const rows = planRows(built(), counter());
    for (const row of rows.dayGoalVideos) {
      expect(row.start_seconds).toBeNull();
      expect(row.end_seconds).toBeNull();
    }
  });

  it("uses a fresh id for every row it creates", () => {
    const rows = planRows(built(), counter());
    const ids = [...rows.sections.map((s) => s.id), ...rows.dayGoals.map((d) => d.id)];
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("targetSectionCount", () => {
  it.each([
    [1, 3],
    [12, 3],
    [30, 5],
    [48, 8],
    [500, 8],
  ])("%i videos -> %i sections", (videos, expected) => {
    expect(targetSectionCount(videos)).toBe(expected);
  });
});
