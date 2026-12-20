import { expect, it } from "vitest";
import { toStreakPlans } from "./history";

it("groups the rows by plan, and knows the day the last video was done", () => {
  const plans = toStreakPlans({
    plans: [
      { id: "a", subject: "A", status: "active", videoCount: 2 },
      { id: "b", subject: "B", status: "paused", videoCount: 2 },
      { id: "c", subject: "C", status: "paused", videoCount: 0 },
    ],
    changes: [
      { planId: "b", status: "active", changedOn: "2026-12-01" },
      { planId: "b", status: "paused", changedOn: "2026-12-04" },
      { planId: "a", status: "active", changedOn: "2026-12-04" },
    ],
    completed: [
      { planId: "a", day: "2026-12-06" },
      { planId: "a", day: "2026-12-05" },
      { planId: "b", day: "2026-12-02" },
    ],
  });
  expect(plans.map((p) => [p.id, p.doneOn, p.studiedDays])).toEqual([
    ["a", "2026-12-06", ["2026-12-06", "2026-12-05"]],
    ["b", null, ["2026-12-02"]],
    ["c", null, []],
  ]);
  expect(plans[1].changes.map((c) => c.status)).toEqual(["active", "paused"]);
});
