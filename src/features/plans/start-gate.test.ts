import { describe, expect, it } from "vitest";
import { MAX_SAVED_PLANS, SAVED_PLANS_MESSAGE, canSaveAnotherPlan, canStartPlan } from "./limits";
import { checkStartGate } from "./start-gate";

const plan = { id: "p1", subject: "Machine Learning" };

describe("checkStartGate", () => {
  it("lets a free student with no active plan start one", () => {
    expect(checkStartGate("free", [], 0)).toEqual({ allowed: true });
  });

  it("blocks a second plan and names the active one", () => {
    const gate = checkStartGate("free", [plan], 1);
    expect(gate.allowed).toBe(false);
    if (!gate.allowed) {
      expect(gate.plan).toEqual(plan);
      expect(gate.message).toBe(
        "You already have an active plan: Machine Learning. Finish or pause it to start a new one.",
      );
    }
  });

  it("points to the oldest active plan if there are several", () => {
    const gate = checkStartGate("free", [plan, { id: "p2", subject: "Biology" }], 2);
    expect(!gate.allowed && gate.plan?.id).toBe("p1");
  });

  it("follows the same rule as canStartPlan", () => {
    for (const tier of ["free", "paid"] as const) {
      for (const count of [0, 1, 2, 5]) {
        const plans = Array.from({ length: count }, (_, i) => ({ id: `p${i}`, subject: `S${i}` }));
        expect(checkStartGate(tier, plans, count).allowed).toBe(
          canStartPlan(tier, count).allowed && canSaveAnotherPlan(count).allowed,
        );
      }
    }
  });

  it(`allows a new plan with ${MAX_SAVED_PLANS - 1} paused plans and none active`, () => {
    expect(checkStartGate("free", [], MAX_SAVED_PLANS - 1)).toEqual({ allowed: true });
  });

  it(`refuses a new plan at ${MAX_SAVED_PLANS} saved plans, for every tier`, () => {
    for (const tier of ["free", "paid"] as const) {
      expect(checkStartGate(tier, [], MAX_SAVED_PLANS)).toEqual({
        allowed: false,
        plan: null,
        message: "You have 3 saved plans. Finish one to start another.",
      });
    }
  });

  it("names the saved-plan cap before the active plan, since pausing would not help", () => {
    const gate = checkStartGate("free", [plan], MAX_SAVED_PLANS);
    expect(!gate.allowed && gate.message).toBe(SAVED_PLANS_MESSAGE);
  });
});

describe("canSaveAnotherPlan", () => {
  it(`allows up to ${MAX_SAVED_PLANS} saved plans`, () => {
    expect(canSaveAnotherPlan(0).allowed).toBe(true);
    expect(canSaveAnotherPlan(MAX_SAVED_PLANS - 1).allowed).toBe(true);
    expect(canSaveAnotherPlan(MAX_SAVED_PLANS)).toEqual({ allowed: false, reason: SAVED_PLANS_MESSAGE });
  });
});
