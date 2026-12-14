import { describe, expect, it } from "vitest";
import { PAUSED_NOTICE, hubRedirect, planAccess } from "./access";
import type { PlanStatus } from "./status";

const ALL: PlanStatus[] = ["active", "paused", "completed", "abandoned"];

describe("planAccess", () => {
  it("active: full overview, hub open, Pause and Finish", () => {
    expect(planAccess("active")).toEqual({
      view: "overview",
      hub: true,
      continueButton: true,
      actions: ["pause", "finish"],
      notice: null,
      notes: { read: true, export: true },
    });
  });

  it("paused: read-only overview with the note, hub closed, Resume and Finish", () => {
    expect(planAccess("paused")).toEqual({
      view: "overview",
      hub: false,
      continueButton: false,
      actions: ["resume", "finish"],
      notice: PAUSED_NOTICE,
      notes: { read: true, export: true },
    });
    expect(PAUSED_NOTICE).toBe("This plan is paused. Resume it to keep studying.");
  });

  it("completed: summary only, no hub, no Continue, no actions", () => {
    expect(planAccess("completed")).toEqual({
      view: "summary",
      hub: false,
      continueButton: false,
      actions: [],
      notice: null,
      notes: { read: true, export: true },
    });
  });

  it("abandoned (unused) is treated like completed", () => {
    expect(planAccess("abandoned")).toEqual(planAccess("completed"));
  });

  it("keeps notes readable and exportable in every status", () => {
    for (const status of ALL) expect(planAccess(status).notes).toEqual({ read: true, export: true });
  });

  it("only offers Continue where the hub is open", () => {
    for (const status of ALL) expect(planAccess(status).continueButton).toBe(planAccess(status).hub);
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
