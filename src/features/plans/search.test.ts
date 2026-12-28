import { describe, expect, it, vi } from "vitest";
import type { PlaylistSearchResult } from "@/server/youtube/client";
import { SEARCH_RESULTS, isExamSubject, searchBySubject, subjectKey, subjectQuery, type SearchDeps } from "./search";

const found: PlaylistSearchResult[] = [{ id: "PL1", title: "T", channelTitle: "C", description: "D" }];

function deps(stored: Map<string, PlaylistSearchResult[]> = new Map()) {
  const calls = { counted: 0, searched: [] as { query: string; max: number }[] };
  const d: SearchDeps = {
    cache: { get: async (k) => stored.get(k) ?? null, set: async (k, r) => void stored.set(k, r) },
    countSearch: async () => void (calls.counted += 1),
    search: async (query, max) => {
      calls.searched.push({ query, max });
      return found;
    },
  };
  return { d, calls, stored };
}

describe("subject search", () => {
  it("normalises the key: case, trimming and runs of spaces", () => {
    expect(subjectKey("  Machine   Learning ")).toBe("v2:machine learning");
    expect(subjectKey("machine learning")).toBe(subjectKey("MACHINE\tLEARNING"));
  });

  it("searches the subject only, with 15 results", async () => {
    const { d, calls } = deps();
    await searchBySubject("  Linear   Algebra ", d);
    expect(calls.searched).toEqual([{ query: "Linear Algebra full course", max: 15 }]);
    expect(SEARCH_RESULTS).toBe(15);
    expect(subjectQuery("Calculus")).not.toMatch(/beginner|advanced|intermediate|day|minute/i);
  });

  it("a miss is counted, searched and saved; the same subject then costs nothing", async () => {
    const { d, calls, stored } = deps();
    expect(await searchBySubject("Calculus", d)).toEqual(found);
    expect(calls.counted).toBe(1);
    expect(stored.get("v2:calculus")).toEqual(found);
    expect(await searchBySubject(" calculus ", d)).toEqual(found);
    expect(calls).toMatchObject({ counted: 1 });
    expect(calls.searched).toHaveLength(1);
  });

  it("a cap stops the search before YouTube is called", async () => {
    const { d, calls } = deps();
    d.countSearch = vi.fn(async () => {
      throw new Error("YT002");
    });
    await expect(searchBySubject("Physics", d)).rejects.toThrow("YT002");
    expect(calls.searched).toHaveLength(0);
  });

  it("an expired or damaged entry (the cache returns null) is a miss", async () => {
    const { d, calls } = deps();
    d.cache.get = async () => null;
    await searchBySubject("Chemistry", d);
    expect(calls.searched).toHaveLength(1);
  });
});

describe("exam subjects", () => {
  it("asks for complete lectures for exam subjects", () => {
    expect(subjectQuery("UPSC  Indian Polity")).toBe("UPSC Indian Polity complete lectures");
    expect(subjectQuery("jee physics")).toBe("jee physics complete lectures");
    expect(subjectQuery("NEET Biology")).toBe("NEET Biology complete lectures");
    expect(subjectQuery("GATE computer science")).toBe("GATE computer science complete lectures");
    expect(subjectQuery("Class 12 chemistry")).toBe("Class 12 chemistry complete lectures");
    expect(subjectQuery("AP Calculus BC")).toBe("AP Calculus BC complete lectures");
    expect(subjectQuery("A-level maths")).toBe("A-level maths complete lectures");
  });

  it("keeps a full course for other subjects, including near-misses", () => {
    for (const subject of ["Machine Learning", "Python", "category theory", "catalysis", "gateway design", "app development", "Apache Spark", "react native"]) {
      expect(isExamSubject(subject), subject).toBe(false);
      expect(subjectQuery(subject)).toBe(`${subject} full course`);
    }
    expect(isExamSubject("ap history")).toBe(false); // lowercase "ap" is too common a word
  });

  it("does not change the cache key", () => {
    expect(subjectKey("UPSC Indian Polity")).toBe("v2:upsc indian polity");
    expect(subjectKey("  Machine   Learning ")).toBe("v2:machine learning");
  });
});
