import { describe, expect, it } from "vitest";
import { planInputSchema, searchQuery } from "./input";

const valid = { subject: "Machine Learning", durationDays: "30", dailyMinutes: "90", level: "beginner" };

describe("planInputSchema", () => {
  it("accepts form values (strings) and turns numbers into numbers", () => {
    expect(planInputSchema.parse(valid)).toEqual({
      subject: "Machine Learning",
      durationDays: 30,
      dailyMinutes: 90,
      level: "beginner",
    });
  });

  it("tidies the subject onto one line", () => {
    const parsed = planInputSchema.parse({ ...valid, subject: "  Machine\n\n  Learning \t " });
    expect(parsed.subject).toBe("Machine Learning");
  });

  it.each([
    ["subject too short", { subject: "a" }],
    ["subject blank", { subject: "   " }],
    ["subject too long", { subject: "x".repeat(101) }],
    ["zero days", { durationDays: "0" }],
    ["too many days", { durationDays: "366" }],
    ["fractional days", { durationDays: "2.5" }],
    ["empty days", { durationDays: "" }],
    ["not a number", { dailyMinutes: "lots" }],
    ["too few minutes", { dailyMinutes: "5" }],
    ["too many minutes", { dailyMinutes: "601" }],
    ["unknown level", { level: "expert" }],
  ])("rejects %s", (_name, change) => {
    expect(planInputSchema.safeParse({ ...valid, ...change }).success).toBe(false);
  });

  it("gives a friendly message", () => {
    const result = planInputSchema.safeParse({ ...valid, durationDays: "400" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].message).toBe("Choose 365 days or fewer.");
  });
});

describe("searchQuery", () => {
  it("adds the level and asks for a full course", () => {
    expect(searchQuery({ subject: "Calculus", level: "beginner" })).toBe("Calculus for beginners full course");
    expect(searchQuery({ subject: "Calculus", level: "advanced" })).toBe("Calculus advanced full course");
  });
});
