import { describe, expect, it } from "vitest";
import { canStartPlan } from "./limits";
import { checkStartGate } from "./start-gate";

const plan = { id: "p1", subject: "Machine Learning" };

describe("checkStartGate", () => {
  it("lets a free student with no active plan start one", () => {
    expect(checkStartGate("free", [])).toEqual({ allowed: true });
  });

  it("blocks a second plan and names the active one", () => {
    const gate = checkStartGate("free", [plan]);
    expect(gate.allowed).toBe(false);
    if (!gate.allowed) {
      expect(gate.plan).toEqual(plan);
      expect(gate.message).toBe(
        "You already have an active plan: Machine Learning. Finish or pause it to start a new one.",
      );
    }
  });

  it("points to the oldest active plan if there are several", () => {
    const gate = checkStartGate("free", [plan, { id: "p2", subject: "Biology" }]);
    expect(!gate.allowed && gate.plan?.id).toBe("p1");
  });

  it("follows the same rule as canStartPlan", () => {
    for (const tier of ["free", "paid"] as const) {
      for (const count of [0, 1, 2, 5]) {
        const plans = Array.from({ length: count }, (_, i) => ({ id: `p${i}`, subject: `S${i}` }));
        expect(checkStartGate(tier, plans).allowed).toBe(canStartPlan(tier, count).allowed);
      }
    }
  });
});
