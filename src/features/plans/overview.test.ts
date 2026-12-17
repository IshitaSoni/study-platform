import { describe, expect, it } from "vitest";
import {
  continueVideoId,
  itemSeconds,
  itemState,
  nextVideoId,
  planDates,
  planProgress,
  planSummary,
  quizDays,
  scheduleContext,
  todayGoal,
  todayText,
  type DayGoal,
  type ScheduleContext,
} from "./overview";
import type { StatusChange } from "./timeline";

const active = (changedOn: string): StatusChange => ({ status: "active", changedOn });
const paused = (changedOn: string): StatusChange => ({ status: "paused", changedOn });

const item = (videoId: string, startSeconds: number | null = null, endSeconds: number | null = null) => ({
  videoId,
  startSeconds,
  endSeconds,
});
const day = (date: string, items: ReturnType<typeof item>[], extra: Partial<DayGoal> = {}): DayGoal => ({
  id: date,
  date,
  isBuffer: false,
  quizSectionId: null,
  items,
  ...extra,
});

// Five days from 1 December: a, b, (c part 1), (c part 2), buffer.
const goals: DayGoal[] = [
  day("2026-12-01", [item("a")]),
  day("2026-12-02", [item("b")], { quizSectionId: "s1" }),
  day("2026-12-03", [item("c", 0, 1800)]),
  day("2026-12-04", [item("c", 1800, 3000)], { quizSectionId: "s2" }),
  day("2026-12-05", [], { isBuffer: true }),
];
const durations = new Map([
  ["a", 600],
  ["b", 900],
  ["c", 3000],
]);
const activeOn = (today: string): ScheduleContext => scheduleContext("active", [active("2026-12-01")], today);

describe("scheduleContext", () => {
  it("starts the current schedule at the last resume, and knows when a paused plan stopped", () => {
    const changes = [active("2026-12-01"), paused("2026-12-03"), active("2026-12-10")];
    expect(scheduleContext("active", changes, "2026-12-12")).toEqual({
      today: "2026-12-12",
      status: "active",
      pausedSince: null,
      scheduleFrom: "2026-12-10",
    });
    expect(scheduleContext("paused", [active("2026-12-01"), paused("2026-12-03")], "2026-12-09")).toMatchObject({
      pausedSince: "2026-12-03",
      scheduleFrom: "2026-12-01",
    });
  });
});

describe("itemState", () => {
  it("marks done, today, upcoming and overdue on an active plan", () => {
    const ctx = activeOn("2026-12-03");
    expect(itemState("2026-12-01", true, ctx)).toBe("done");
    expect(itemState("2026-12-02", false, ctx)).toBe("overdue");
    expect(itemState("2026-12-03", false, ctx)).toBe("today");
    expect(itemState("2026-12-04", false, ctx)).toBe("upcoming");
  });

  it("done wins over every other state", () => {
    const ctx = scheduleContext("paused", [active("2026-12-01"), paused("2026-12-02")], "2026-12-09");
    expect(itemState("2026-12-05", true, ctx)).toBe("done");
  });

  it("on a paused plan, days from the pause are paused, earlier unfinished ones overdue, nothing is today", () => {
    const ctx = scheduleContext("paused", [active("2026-12-01"), paused("2026-12-03")], "2026-12-04");
    expect(itemState("2026-12-02", false, ctx)).toBe("overdue");
    expect(itemState("2026-12-03", false, ctx)).toBe("paused");
    expect(itemState("2026-12-04", false, ctx)).toBe("paused");
  });

  it("after resuming, unfinished videos from the old days are shown as rescheduled, not overdue", () => {
    const ctx = scheduleContext("active", [active("2026-12-01"), paused("2026-12-03"), active("2026-12-10")], "2026-12-11");
    expect(itemState("2026-12-02", false, ctx)).toBe("rescheduled");
    expect(itemState("2026-12-10", false, ctx)).toBe("overdue");
    expect(itemState("2026-12-11", false, ctx)).toBe("today");
  });
});

describe("planProgress", () => {
  it("counts each video once and rounds the percent down", () => {
    expect(planProgress(["a", "b", "c"], new Set(["a"]))).toEqual({ done: 1, total: 3, percent: 33 });
    expect(planProgress(["a", "b", "c"], new Set(["a", "b"]))).toEqual({ done: 2, total: 3, percent: 66 });
    expect(planProgress(["a", "a", "b"], new Set(["a", "b"]))).toEqual({ done: 2, total: 2, percent: 100 });
  });

  it("is 0% for a plan without videos, and ignores done videos outside the plan", () => {
    expect(planProgress([], new Set())).toEqual({ done: 0, total: 0, percent: 0 });
    expect(planProgress(["a"], new Set(["z"]))).toEqual({ done: 0, total: 1, percent: 0 });
  });

  it("is never 100% until every video is done", () => {
    const ids = Array.from({ length: 1000 }, (_, i) => `v${i}`);
    expect(planProgress(ids, new Set(ids.slice(1))).percent).toBe(99);
  });
});

describe("itemSeconds", () => {
  it("uses the part of a split video, otherwise the whole video", () => {
    expect(itemSeconds(item("c", 1800, 3000), durations)).toBe(1200);
    expect(itemSeconds(item("a"), durations)).toBe(600);
    expect(itemSeconds(item("unknown"), durations)).toBe(0);
  });
});

describe("todayGoal", () => {
  it("lists today's videos and the minutes left", () => {
    const goal = todayGoal(goals, activeOn("2026-12-03"), new Set(["a", "b"]), durations);
    expect(goal.day?.date).toBe("2026-12-03");
    expect(goal.items.map((i) => [i.item.videoId, i.state])).toEqual([["c", "today"]]);
    expect(goal.secondsLeft).toBe(1800);
    expect(goal.catchUp).toEqual([]);
  });

  it("adds unfinished videos from earlier days as catch-up", () => {
    const goal = todayGoal(goals, activeOn("2026-12-03"), new Set(), durations);
    expect(goal.catchUp.map((i) => [i.item.videoId, i.date])).toEqual([
      ["a", "2026-12-01"],
      ["b", "2026-12-02"],
    ]);
    expect(goal.catchUpSeconds).toBe(1500);
  });

  it("does not count videos already done today", () => {
    const goal = todayGoal(goals, activeOn("2026-12-01"), new Set(["a"]), durations);
    expect(goal.items[0].state).toBe("done");
    expect(goal.secondsLeft).toBe(0);
  });

  it("shows a buffer day as today's goal with no videos", () => {
    const goal = todayGoal(goals, activeOn("2026-12-05"), new Set(["a", "b", "c"]), durations);
    expect(goal.day?.isBuffer).toBe(true);
    expect(goal.items).toEqual([]);
  });

  it("has no day before the start, after the end, or while paused", () => {
    expect(todayGoal(goals, activeOn("2026-11-30"), new Set(), durations).day).toBeNull();
    expect(todayGoal(goals, activeOn("2026-12-20"), new Set(["a", "b", "c"]), durations).day).toBeNull();
    const pausedCtx = scheduleContext("paused", [active("2026-12-01"), paused("2026-12-03")], "2026-12-03");
    const goal = todayGoal(goals, pausedCtx, new Set(), durations);
    expect(goal.day).toBeNull();
    expect(goal.items).toEqual([]);
  });
});

describe("nextVideoId", () => {
  it("is the earliest unfinished video, overdue ones first", () => {
    expect(nextVideoId(goals, activeOn("2026-12-03"), new Set(["a"]))).toBe("b");
    expect(nextVideoId(goals, activeOn("2026-12-03"), new Set(["a", "b"]))).toBe("c");
  });

  it("skips videos left on days before the last resume", () => {
    const ctx = scheduleContext("active", [active("2026-12-01"), paused("2026-12-02"), active("2026-12-03")], "2026-12-03");
    expect(nextVideoId(goals, ctx, new Set())).toBe("c");
  });

  it("is null when everything is done", () => {
    expect(nextVideoId(goals, activeOn("2026-12-03"), new Set(["a", "b", "c"]))).toBeNull();
  });
});

describe("planDates", () => {
  it("runs from the start date to the last scheduled day", () => {
    expect(planDates("2026-12-01", 5, goals)).toEqual({ start: "2026-12-01", end: "2026-12-05" });
  });

  it("uses the planned length when nothing is scheduled", () => {
    expect(planDates("2026-12-01", 10, [])).toEqual({ start: "2026-12-01", end: "2026-12-10" });
  });
});

describe("quizDays", () => {
  it("maps each section to its quiz day", () => {
    expect(quizDays(goals)).toEqual(
      new Map([
        ["s1", "2026-12-02"],
        ["s2", "2026-12-04"],
      ]),
    );
  });
});

describe("planSummary", () => {
  const sections = [{ videoIds: ["a", "b"] }, { videoIds: ["c"] }, { videoIds: [] }];

  it("counts finished sections (empty ones ignored) and progress", () => {
    const summary = planSummary(sections, new Set(["a", "b"]), [], "UTC");
    expect(summary.progress).toEqual({ done: 2, total: 3, percent: 66 });
    expect(summary).toMatchObject({ sectionsFinished: 1, sectionsTotal: 2 });
  });

  it("counts distinct study days in the student's timezone", () => {
    const completedAt = [
      "2026-12-01T10:00:00Z",
      "2026-12-01T12:00:00Z", // same day
      "2026-12-01T20:00:00Z", // 2 December in Kolkata, 1 December in UTC
    ];
    expect(planSummary(sections, new Set(), completedAt, "UTC").daysStudied).toBe(1);
    expect(planSummary(sections, new Set(), completedAt, "Asia/Kolkata").daysStudied).toBe(2);
    expect(planSummary(sections, new Set(), [], "UTC").daysStudied).toBe(0);
  });
});

describe("continueVideoId", () => {
  const order = ["a", "b", "c"];

  it("opens the next video due, including an overdue one", () => {
    expect(continueVideoId(goals, activeOn("2026-12-03"), new Set(["b"]), order)).toBe("a");
    expect(continueVideoId(goals, activeOn("2026-12-02"), new Set(["a"]), order)).toBe("b");
  });

  it("falls back to the first unfinished video when none is scheduled", () => {
    // Before the last resume, every unfinished day is "rescheduled", so nothing is due.
    const ctx = scheduleContext("active", [active("2026-12-01"), paused("2026-12-02"), active("2026-12-20")], "2026-12-20");
    expect(continueVideoId(goals, ctx, new Set(["a"]), order)).toBe("b");
    expect(continueVideoId([], activeOn("2026-12-01"), new Set(), order)).toBe("a");
  });

  it("is null when every video is done", () => {
    expect(continueVideoId(goals, activeOn("2026-12-03"), new Set(order), order)).toBeNull();
  });
});

describe("todayText", () => {
  const text = (today: string, done: string[] = []) =>
    todayText(todayGoal(goals, activeOn(today), new Set(done), durations), activeOn(today), "2026-12-01");

  it("gives today's videos and minutes left", () => {
    expect(text("2026-12-03", ["a", "b"])).toEqual({ summary: "1 video left today, about 30 min.", catchUp: null });
  });

  it("says when today's videos are done", () => {
    expect(text("2026-12-01", ["a"]).summary).toBe("Today's videos are done.");
  });

  it("adds a catch-up line for earlier videos not done", () => {
    expect(text("2026-12-03")).toEqual({
      summary: "1 video left today, about 30 min.",
      catchUp: "Catch-up: 2 videos from earlier days, about 25 min.",
    });
  });

  it("names a catch-up day", () => {
    expect(text("2026-12-05", ["a", "b", "c"]).summary).toBe("Catch-up and revision day. No new videos today.");
  });

  it("before the start, gives the start date; after the last day, says nothing is scheduled", () => {
    expect(text("2026-11-30").summary).toBe("Your plan starts on 1 December 2026.");
    expect(text("2026-12-09", ["a", "b", "c"]).summary).toBe("No new videos are scheduled today.");
  });
});
