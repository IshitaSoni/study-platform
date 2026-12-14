import { describe, expect, it } from "vitest";
import {
  MAX_NEW_PLANS,
  MAX_SAVED_PLANS,
  SAVED_PLANS_MESSAGE,
  canSaveAnotherPlan,
  canStartPlan,
} from "./limits";
import { checkStartGate, type StartGateInput } from "./start-gate";

const plan = { id: "p1", subject: "Machine Learning" };
const now = new Date("2027-01-15T12:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

const base: StartGateInput = {
  tier: "free",
  activePlans: [],
  savedPlanCount: 0,
  planCreations: [],
  now,
  timeZone: "UTC",
};

describe("checkStartGate", () => {
  it("lets a free student with no active plan start one", () => {
    expect(checkStartGate(base)).toEqual({ allowed: true });
  });

  it("blocks a second plan and names the active one", () => {
    const gate = checkStartGate({ ...base, activePlans: [plan], savedPlanCount: 1 });
    expect(gate.allowed).toBe(false);
    if (!gate.allowed) {
      expect(gate.plan).toEqual(plan);
      expect(gate.message).toBe(
        "You already have an active plan: Machine Learning. Finish or pause it to start a new one.",
      );
    }
  });

  it("points to the oldest active plan if there are several", () => {
    const gate = checkStartGate({ ...base, activePlans: [plan, { id: "p2", subject: "Biology" }], savedPlanCount: 2 });
    expect(!gate.allowed && gate.plan?.id).toBe("p1");
  });

  it("follows the same rule as canStartPlan", () => {
    for (const tier of ["free", "paid"] as const) {
      for (const count of [0, 1, 2, 5]) {
        const activePlans = Array.from({ length: count }, (_, i) => ({ id: `p${i}`, subject: `S${i}` }));
        expect(checkStartGate({ ...base, tier, activePlans, savedPlanCount: count }).allowed).toBe(
          canStartPlan(tier, count).allowed && canSaveAnotherPlan(count).allowed,
        );
      }
    }
  });

  it(`allows a new plan with ${MAX_SAVED_PLANS - 1} paused plans and none active`, () => {
    expect(checkStartGate({ ...base, savedPlanCount: MAX_SAVED_PLANS - 1 })).toEqual({ allowed: true });
  });

  it(`refuses a new plan at ${MAX_SAVED_PLANS} saved plans, for every tier`, () => {
    for (const tier of ["free", "paid"] as const) {
      expect(checkStartGate({ ...base, tier, savedPlanCount: MAX_SAVED_PLANS })).toEqual({
        allowed: false,
        plan: null,
        message: "You have 3 saved plans. Finish one to start another.",
      });
    }
  });

  it("names the saved-plan cap before the active plan, since pausing would not help", () => {
    const gate = checkStartGate({ ...base, activePlans: [plan], savedPlanCount: MAX_SAVED_PLANS });
    expect(!gate.allowed && gate.message).toBe(SAVED_PLANS_MESSAGE);
  });

  it(`refuses a ${MAX_NEW_PLANS + 1}th plan in 30 days, with the date in the student's timezone`, () => {
    // The oldest of the five was created 20 days ago at 12:00 UTC, so a place frees in 10 days:
    // 25 January at 12:00 UTC, which is still 25 January in Kolkata but 26 January in Auckland.
    const planCreations = [20, 15, 10, 5, 1].map(daysAgo);
    expect(checkStartGate({ ...base, planCreations, timeZone: "Asia/Kolkata" })).toEqual({
      allowed: false,
      plan: null,
      message: "You've created 5 plans in the last 30 days. You can create another on 25 January 2027.",
    });
    const auckland = checkStartGate({ ...base, planCreations, timeZone: "Pacific/Auckland" });
    expect(!auckland.allowed && auckland.message).toContain("on 26 January 2027.");
  });

  it("names the 30-day limit before the other limits, since only waiting helps", () => {
    const gate = checkStartGate({
      ...base,
      activePlans: [plan],
      savedPlanCount: MAX_SAVED_PLANS,
      planCreations: [1, 2, 3, 4, 5].map(daysAgo),
    });
    expect(!gate.allowed && gate.message).toMatch(/^You've created 5 plans/);
  });

  it("ignores plans created more than 30 days ago", () => {
    const planCreations = [40, 35, 31, 3, 2, 1].map(daysAgo);
    expect(checkStartGate({ ...base, planCreations })).toEqual({ allowed: true });
  });
});

describe("canSaveAnotherPlan", () => {
  it(`allows up to ${MAX_SAVED_PLANS} saved plans`, () => {
    expect(canSaveAnotherPlan(0).allowed).toBe(true);
    expect(canSaveAnotherPlan(MAX_SAVED_PLANS - 1).allowed).toBe(true);
    expect(canSaveAnotherPlan(MAX_SAVED_PLANS)).toEqual({ allowed: false, reason: SAVED_PLANS_MESSAGE });
  });
});
