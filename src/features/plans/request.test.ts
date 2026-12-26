import { describe, expect, it } from "vitest";
import { planRequestSchema } from "./request";

const base = {
  playlistId: "PLabcdefghijk12345",
  subject: "Calculus",
  durationDays: 30,
  dailyMinutes: 60,
  level: "beginner",
};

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
