import { describe, expect, it } from "vitest";
import { MAX_PAUSED_PLANS } from "./limits";
import { availableActions, planTransition, type PlanAction, type PlanStatus, type TransitionContext } from "./status";

const free: TransitionContext = { tier: "free", otherActivePlans: [], otherPausedCount: 0 };
const other = { id: "p2", subject: "Biology" };

describe("planTransition", () => {
  it("allows exactly the documented changes", () => {
    const statuses: PlanStatus[] = ["active", "paused", "completed", "abandoned"];
    const actions: PlanAction[] = ["pause", "resume", "finish"];
    const allowed = new Set(["active:pause", "paused:resume", "active:finish", "paused:finish"]);
    for (const status of statuses) {
      for (const action of actions) {
        const result = planTransition(status, action, free);
        expect(result.ok, `${status} + ${action}`).toBe(allowed.has(`${status}:${action}`));
      }
    }
  });

  it("moves to the right status", () => {
    expect(planTransition("active", "pause", free)).toEqual({ ok: true, to: "paused" });
    expect(planTransition("paused", "resume", free)).toEqual({ ok: true, to: "active" });
    expect(planTransition("active", "finish", free)).toEqual({ ok: true, to: "completed" });
    expect(planTransition("paused", "finish", free)).toEqual({ ok: true, to: "completed" });
  });

  it("keeps a finished plan finished", () => {
    expect(planTransition("completed", "resume", free)).toMatchObject({ ok: false, reason: "not_allowed" });
    expect(planTransition("completed", "finish", free)).toMatchObject({
      ok: false,
      message: "This plan is already finished.",
    });
  });

  it(`caps paused plans at ${MAX_PAUSED_PLANS}`, () => {
    expect(planTransition("active", "pause", { ...free, otherPausedCount: MAX_PAUSED_PLANS - 1 }).ok).toBe(true);
    const result = planTransition("active", "pause", { ...free, otherPausedCount: MAX_PAUSED_PLANS });
    expect(result).toMatchObject({ ok: false, reason: "paused_limit" });
    if (!result.ok) expect(result.message).toContain(`${MAX_PAUSED_PLANS} paused plans`);
  });

  it("refuses to resume while another plan is active, naming it", () => {
    const result = planTransition("paused", "resume", { ...free, otherActivePlans: [other] });
    expect(result).toEqual({
      ok: false,
      reason: "active_limit",
      message: "You already have an active plan: Biology. Finish or pause it to resume this one.",
    });
  });

  it("uses the tier rule from limits.ts for resuming", () => {
    expect(planTransition("paused", "resume", { ...free, tier: "paid", otherActivePlans: [other] }).ok).toBe(true);
  });

  it("does not limit finishing or pausing by other active plans", () => {
    const busy = { ...free, otherActivePlans: [other] };
    expect(planTransition("paused", "finish", busy).ok).toBe(true);
    expect(planTransition("active", "pause", busy).ok).toBe(true);
  });
});

describe("availableActions", () => {
  it("offers the buttons each status allows", () => {
    expect(availableActions("active")).toEqual(["pause", "finish"]);
    expect(availableActions("paused")).toEqual(["resume", "finish"]);
    expect(availableActions("completed")).toEqual([]);
    expect(availableActions("abandoned")).toEqual([]);
  });
});
