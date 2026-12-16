import { describe, expect, it } from "vitest";
import { availableActions, planTransition, switchMessage, type PlanAction, type PlanStatus, type TransitionContext } from "./status";

const free: TransitionContext = { tier: "free", otherActivePlans: [] };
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
    expect(planTransition("active", "pause", free)).toEqual({ ok: true, to: "paused", pauses: [] });
    expect(planTransition("paused", "resume", free)).toEqual({ ok: true, to: "active", pauses: [] });
    expect(planTransition("active", "finish", free)).toEqual({ ok: true, to: "completed", pauses: [] });
    expect(planTransition("paused", "finish", free)).toEqual({ ok: true, to: "completed", pauses: [] });
  });

  it("keeps a finished plan finished", () => {
    expect(planTransition("completed", "resume", free)).toMatchObject({ ok: false, reason: "not_allowed" });
    expect(planTransition("completed", "finish", free)).toMatchObject({
      ok: false,
      message: "This plan is already finished.",
    });
  });

  it("does not limit how many plans can be paused (the saved-plan cap is on new plans)", () => {
    expect(planTransition("active", "pause", free)).toEqual({ ok: true, to: "paused", pauses: [] });
  });

  it("switches plans on resume: pauses the other active plan first", () => {
    expect(planTransition("paused", "resume", { ...free, otherActivePlans: [other] })).toEqual({
      ok: true,
      to: "active",
      pauses: [other],
    });
  });

  it("uses the tier rule from limits.ts for resuming: a paid student pauses nothing", () => {
    expect(planTransition("paused", "resume", { ...free, tier: "paid", otherActivePlans: [other] })).toEqual({
      ok: true,
      to: "active",
      pauses: [],
    });
  });

  it("never pauses another plan for pause or finish", () => {
    const busy = { ...free, otherActivePlans: [other] };
    expect(planTransition("paused", "finish", busy)).toMatchObject({ pauses: [] });
    expect(planTransition("active", "pause", busy)).toMatchObject({ pauses: [] });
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

describe("switchMessage", () => {
  it("names the plan that resuming will pause", () => {
    expect(switchMessage([{ id: "p2", subject: "Biology" }])).toBe(
      "Resuming this plan will pause Biology. You can resume it later.",
    );
    expect(switchMessage([])).toBeNull();
  });
});
