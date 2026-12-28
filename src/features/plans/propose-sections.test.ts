import { describe, expect, it, vi } from "vitest";
import type { LlmProvider, LlmRequest } from "@/server/ai";
import { AiProviderError } from "@/server/ai";
import { AiCapError, withUsageCaps, type UsageCounter } from "@/server/ai/usage";
import { proposeSections, type SectionFailureCategory } from "./propose-sections";

const videos = Array.from({ length: 6 }, (_, i) => ({ id: `v${i}`, title: `Lecture ${i}`, durationSec: 600 }));

/** Answers each call with the next reply, and records what it was sent. */
function scripted(...replies: unknown[]) {
  const requests: LlmRequest[] = [];
  const provider: LlmProvider = {
    name: "fake",
    generate: async (request) => {
      requests.push(request);
      const reply = replies[Math.min(requests.length - 1, replies.length - 1)];
      return typeof reply === "string" ? reply : JSON.stringify(reply);
    },
  };
  return { provider, requests };
}

const quiet = { log: () => undefined };
const good = { sections: [{ name: "Basics", firstVideo: 1 }, { name: "Advanced", firstVideo: 4 }] };

describe("proposeSections", () => {
  it("builds the sections from where each starts, in playlist order", async () => {
    const { provider, requests } = scripted(good);
    const result = await proposeSections(provider, "Calculus", videos, quiet);
    expect(result.namedByAi).toBe(true);
    expect(result.sections).toEqual([
      { name: "Basics", videoIds: ["v0", "v1", "v2"] },
      { name: "Advanced", videoIds: ["v3", "v4", "v5"] },
    ]);
    expect(requests).toHaveLength(1);
  });

  it("sends video numbers and titles but never video ids", async () => {
    const { provider, requests } = scripted(good);
    await proposeSections(provider, "Calculus", videos, quiet);
    expect(requests[0].user).toMatch(/"n":\s*1\b/);
    expect(requests[0].user).not.toMatch(/"id"|v0|videoIds/);
  });

  it("retries once, telling the model what was wrong, then uses a good reply", async () => {
    const { provider, requests } = scripted(
      { sections: [{ name: "A", firstVideo: 1 }, { name: "B", firstVideo: 1 }] },
      good,
    );
    const result = await proposeSections(provider, "Calculus", videos, quiet);
    expect(result.namedByAi).toBe(true);
    expect(requests).toHaveLength(2);
    expect(requests[1].user).toContain("strictly increase");
  });

  it.each([
    ["does not start at video 1", { sections: [{ name: "A", firstVideo: 2 }] }],
    ["goes past the last video", { sections: [{ name: "A", firstVideo: 1 }, { name: "B", firstVideo: 7 }] }],
    ["goes backwards", { sections: [{ name: "A", firstVideo: 1 }, { name: "B", firstVideo: 4 }, { name: "C", firstVideo: 3 }] }],
    ["has more than 8 sections", { sections: Array.from({ length: 9 }, (_, i) => ({ name: `S${i}`, firstVideo: i + 1 })) }],
    ["is not the right shape", { sections: [{ name: "A", videoIds: ["v0"] }] }],
    ["is not JSON", "not sections"],
  ])("splits evenly after two replies whose sections %s", async (_label, reply) => {
    const { provider, requests } = scripted(reply);
    const categories: SectionFailureCategory[] = [];
    const result = await proposeSections(provider, "Calculus", videos, { log: (c) => categories.push(c) });
    expect(result.namedByAi).toBe(false);
    expect(result.sections.flatMap((s) => s.videoIds)).toEqual(videos.map((v) => v.id));
    expect(requests).toHaveLength(2);
    expect(categories).toEqual(["invalid_reply"]);
  });

  it("splits evenly when the provider fails, keeping the reason for the preview", async () => {
    const failing: LlmProvider = {
      name: "fake",
      generate: async () => {
        throw new AiProviderError("busy", 429);
      },
    };
    const categories: SectionFailureCategory[] = [];
    const failed = await proposeSections(failing, "Calculus", videos, { log: (c) => categories.push(c) });
    expect(failed.namedByAi).toBe(false);
    expect(failed.failure).toBeInstanceOf(AiProviderError);
    expect(categories).toEqual(["provider"]);
  });

  it("stops at the deadline and splits evenly", async () => {
    const hanging: LlmProvider = {
      name: "fake",
      generate: (request) =>
        new Promise((_, reject) => {
          request.signal?.addEventListener("abort", () =>
            reject(new AiProviderError("stopped", undefined, { category: "timeout" })),
          );
        }),
    };
    const result = await proposeSections(hanging, "Calculus", videos, { deadlineMs: 20, log: () => undefined });
    expect(result.namedByAi).toBe(false);
    expect((result.failure as AiProviderError).category).toBe("timeout");
  });

  it("counts every call, retry included, and stops at the daily cap", async () => {
    const used: number[] = [];
    const limit = 3;
    const counter: UsageCounter = {
      consume: vi.fn(async () => {
        if (used.length >= limit) throw new AiCapError("AI001");
        used.push(used.length + 1);
        return used.length;
      }),
      refundAiCall: vi.fn(async () => undefined),
    };
    const bad = { sections: [{ name: "A", firstVideo: 2 }] };
    const { provider, requests } = scripted(bad);
    const capped = withUsageCaps(provider, counter);

    const first = await proposeSections(capped, "Calculus", videos, quiet); // 2 calls: reply and retry
    const second = await proposeSections(capped, "Calculus", videos, quiet); // 1 call, then the cap
    const third = await proposeSections(capped, "Calculus", videos, quiet); // refused before sending
    expect(first.namedByAi).toBe(false);
    expect(second.failure).toBeInstanceOf(AiCapError);
    expect(third.failure).toBeInstanceOf(AiCapError);
    expect(requests).toHaveLength(3);
    expect(used).toHaveLength(3);
  });
});
