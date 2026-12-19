import { describe, expect, it } from "vitest";
import { activeCard, type ActiveCardInput } from "./active-card";
import { scheduleContext, type DayGoal } from "./overview";

const goals: DayGoal[] = [
  { id: "1", date: "2026-12-01", isBuffer: false, quizSectionId: null, items: [{ videoId: "a", startSeconds: null, endSeconds: null }] },
  { id: "2", date: "2026-12-02", isBuffer: false, quizSectionId: null, items: [{ videoId: "b", startSeconds: null, endSeconds: null }] },
];
const input = (done: string[], today = "2026-12-02"): ActiveCardInput => ({
  planId: "p1",
  goals,
  ctx: scheduleContext("active", [{ status: "active", changedOn: "2026-12-01" }], today),
  done: new Set(done),
  order: ["a", "b"],
  durations: new Map([
    ["a", 600],
    ["b", 1200],
  ]),
  titles: new Map([
    ["a", "Alpha"],
    ["b", "Beta"],
  ]),
  start: "2026-12-01",
  end: "2026-12-02",
  doneOn: done.length === 2 ? "2026-12-01" : null,
});

describe("activeCard", () => {
  it("continues with the next unfinished video, with today's goal", () => {
    expect(activeCard(input(["a"]))).toEqual({
      kind: "continue",
      href: "/plans/p1/watch/b",
      title: "Beta",
      planDay: "Day 2 of 2 · last day",
      pace: "On track",
      today: { summary: "1 video left today, about 20 min.", catchUp: null },
    });
  });

  it("continues with an overdue video first", () => {
    const card = activeCard(input([]));
    expect(card).toMatchObject({ kind: "continue", title: "Alpha", pace: "Behind: 1 video, about 10 min" });
    if (card.kind === "continue") expect(card.today.catchUp).toBe("Catch-up: 1 video from earlier days, about 10 min.");
  });

  it("offers to finish the plan when every video is done", () => {
    expect(activeCard(input(["a", "b"]))).toEqual({
      kind: "all_done",
      href: "/plans/p1",
      message: "You finished 1 day early.",
    });
  });
});
