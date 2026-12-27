import { describe, expect, it } from "vitest";
import { planRequestSchema } from "./request";

const base = {
  playlistId: "PLabcdefghijk12345",
  subject: "Calculus",
  durationDays: 30,
  dailyMinutes: 60,
  level: "beginner",
};

const noLevel = { playlistId: base.playlistId, subject: base.subject, durationDays: base.durationDays, dailyMinutes: base.dailyMinutes };

describe("planRequestSchema", () => {
  it("accepts the first request, with no sections yet", () => {
    const parsed = planRequestSchema.parse(base);
    expect(parsed.sections).toBeUndefined();
    expect(parsed.skipped).toEqual([]);
    expect(parsed.namedByAi).toBe(true);
    expect(parsed.source).toBe("search");
  });

  it("records a pasted link as the source", () => {
    expect(planRequestSchema.parse({ ...base, source: "link" }).source).toBe("link");
  });

  it("gives a link plan no level, even if the browser sends one", () => {
    expect(planRequestSchema.parse({ ...noLevel, source: "link" }).level).toBeNull();
    expect(planRequestSchema.parse({ ...base, source: "link" }).level).toBeNull();
    expect(planRequestSchema.parse({ ...noLevel, level: null, source: "link" }).level).toBeNull();
  });

  it("still needs a level for a search plan", () => {
    expect(planRequestSchema.safeParse(noLevel).success).toBe(false);
    expect(planRequestSchema.safeParse({ ...base, level: null }).success).toBe(false);
    expect(planRequestSchema.parse(base).level).toBe("beginner");
  });

  it("words the daily time limits in hours and minutes", () => {
    const short = planRequestSchema.safeParse({ ...base, dailyMinutes: 5 });
    const long = planRequestSchema.safeParse({ ...base, dailyMinutes: 601 });
    expect(!short.success && short.error.issues[0].message).toBe("Choose at least 10 min a day.");
    expect(!long.success && long.error.issues[0].message).toBe("Choose 10 h a day or less.");
  });

  it("accepts sections sent back with skipped indexes", () => {
    const parsed = planRequestSchema.parse({
      ...base,
      sections: [{ name: " Basics ", videoIds: ["a", "b"] }],
      skipped: [0],
    });
    expect(parsed.sections?.[0].name).toBe("Basics");
  });

  it.each([
    ["a URL instead of an id", { playlistId: "https://example.com/?list=PLabcdefghijk123" }],
    ["an id that is too short", { playlistId: "PL1" }],
    ["no sections in the list", { sections: [] }],
    ["a section with no videos", { sections: [{ name: "x", videoIds: [] }] }],
    ["a blank section name", { sections: [{ name: "  ", videoIds: ["a"] }] }],
    ["a very long section name", { sections: [{ name: "x".repeat(81), videoIds: ["a"] }] }],
    ["too many sections", { sections: Array.from({ length: 13 }, () => ({ name: "x", videoIds: ["a"] })) }],
    ["a negative skipped index", { skipped: [-1] }],
    ["a fractional skipped index", { skipped: [1.5] }],
    ["days out of range", { durationDays: 400 }],
    ["an unknown source", { source: "upload" }],
    ["a Mix", { playlistId: "RDdQw4w9WgXcQ" }],
    ["Liked videos", { playlistId: "LL" }],
  ])("rejects %s", (_name, change) => {
    expect(planRequestSchema.safeParse({ ...base, ...change }).success).toBe(false);
  });
});
