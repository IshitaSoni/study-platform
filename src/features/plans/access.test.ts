import { describe, expect, it } from "vitest";
import {
  LOCKED_SCHEDULE_TEXT,
  PAUSED_NOTICE,
  TEASER_DAYS,
  hubRedirect,
  planAccess,
  resumeButtonLabel,
  visibleDays,
} from "./access";
import type { PlanStatus } from "./status";

const ALL: PlanStatus[] = ["active", "paused", "completed", "abandoned"];
const NOTES = { read: true, export: true };

describe("planAccess", () => {
  it("active: full overview with the whole day-by-day list and YouTube links, hub open, Pause and Finish", () => {
    expect(planAccess("active")).toEqual({
      view: "overview",
      schedule: "full",
      videoLinks: true,
      hub: true,
      continueButton: true,
      actions: ["pause", "finish"],
      notice: null,
      notes: NOTES,
    });
  });

  it("paused: read-only overview, locked teaser without links, hub closed, Resume and Finish", () => {
    expect(planAccess("paused")).toEqual({
      view: "overview",
      schedule: "teaser",
      videoLinks: false,
      hub: false,
      continueButton: false,
      actions: ["resume", "finish"],
      notice: PAUSED_NOTICE,
      notes: NOTES,
    });
    expect(PAUSED_NOTICE).toBe("This plan is paused. Resume it to keep studying.");
  });

  it("completed: summary only, no day-by-day list, no hub, no Continue, no actions", () => {
    expect(planAccess("completed")).toEqual({
      view: "summary",
      schedule: "none",
      videoLinks: false,
      hub: false,
      continueButton: false,
      actions: [],
      notice: null,
      notes: NOTES,
    });
  });

  it("abandoned (unused) is treated like completed", () => {
    expect(planAccess("abandoned")).toEqual(planAccess("completed"));
  });

  it("keeps notes readable and exportable in every status", () => {
    for (const status of ALL) expect(planAccess(status).notes).toEqual(NOTES);
  });

  it("only offers Continue where the hub is open, and only links videos in the full list", () => {
    for (const status of ALL) {
      const access = planAccess(status);
      expect(access.continueButton).toBe(access.hub);
      expect(access.videoLinks).toBe(access.schedule === "full");
    }
  });
});

describe("visibleDays", () => {
  const days = Array.from({ length: 10 }, (_, i) => `day ${i + 1}`);

  it("shows every day of an active plan", () => {
    expect(visibleDays(planAccess("active"), days)).toEqual(days);
  });

  it(`shows only the first ${TEASER_DAYS} days of a paused plan`, () => {
    expect(TEASER_DAYS).toBe(3);
    expect(visibleDays(planAccess("paused"), days)).toEqual(["day 1", "day 2", "day 3"]);
    expect(visibleDays(planAccess("paused"), days.slice(0, 2))).toEqual(["day 1", "day 2"]);
  });

  it("shows no days of a completed plan", () => {
    expect(visibleDays(planAccess("completed"), days)).toEqual([]);
    expect(visibleDays(planAccess("abandoned"), days)).toEqual([]);
  });
});

describe("resumeButtonLabel and the locked text", () => {
  it("offers a switch when another plan is active, otherwise a plain resume", () => {
    expect(resumeButtonLabel({ id: "p2", subject: "Biology" })).toBe("Switch to this plan to resume");
    expect(resumeButtonLabel(null)).toBe("Resume this plan");
  });

  it("tells screen reader users the list is locked", () => {
    expect(LOCKED_SCHEDULE_TEXT).toBe("The day-by-day plan is locked until you resume this plan.");
  });
});

describe("hubRedirect", () => {
  it("opens the hub for an active plan only; otherwise sends the student to the plan page", () => {
    expect(hubRedirect("active", "p1")).toBeNull();
    expect(hubRedirect("paused", "p1")).toBe("/plans/p1");
    expect(hubRedirect("completed", "p1")).toBe("/plans/p1");
    expect(hubRedirect("abandoned", "p1")).toBe("/plans/p1");
  });
});
