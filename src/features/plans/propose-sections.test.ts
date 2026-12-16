import { describe, expect, it } from "vitest";
import type { LlmProvider } from "@/server/ai";
import { AiProviderError } from "@/server/ai";
import { proposeSections } from "./propose-sections";

const videos = Array.from({ length: 6 }, (_, i) => ({ id: `v${i}`, title: `Lecture ${i}`, durationSec: 600 }));

const replying = (value: unknown): LlmProvider => ({
  name: "fake",
  generate: async () => JSON.stringify(value),
});

describe("proposeSections", () => {
  it("uses the AI's sections when they cover every video in order", async () => {
    const result = await proposeSections(
      replying({
        sections: [
          { name: "Basics", videoIds: ["v0", "v1", "v2"] },
          { name: "Advanced", videoIds: ["v3", "v4", "v5"] },
        ],
      }),
      "Calculus",
      videos,
    );
    expect(result.namedByAi).toBe(true);
    expect(result.sections.map((s) => s.name)).toEqual(["Basics", "Advanced"]);
  });

  it("splits evenly when the AI skips a video or invents one", async () => {
    const skipped = await proposeSections(
      replying({ sections: [{ name: "Basics", videoIds: ["v0", "v1"] }] }),
      "Calculus",
      videos,
    );
    expect(skipped.namedByAi).toBe(false);
    expect(skipped.sections.flatMap((s) => s.videoIds)).toEqual(videos.map((v) => v.id));

    const invented = await proposeSections(
      replying({ sections: [{ name: "X", videoIds: ["v0", "v1", "v2", "v3", "v4", "nope"] }] }),
      "Calculus",
      videos,
    );
    expect(invented.namedByAi).toBe(false);
  });

  it("splits evenly when the AI reorders videos", async () => {
    const result = await proposeSections(
      replying({ sections: [{ name: "X", videoIds: ["v1", "v0", "v2", "v3", "v4", "v5"] }] }),
      "Calculus",
      videos,
    );
    expect(result.namedByAi).toBe(false);
  });

  it("splits evenly when the AI fails or returns nonsense", async () => {
    const failing: LlmProvider = {
      name: "fake",
      generate: async () => {
        throw new AiProviderError("busy", 429);
      },
    };
    const failed = await proposeSections(failing, "Calculus", videos);
    expect(failed.namedByAi).toBe(false);
    expect(failed.failure).toBeInstanceOf(AiProviderError);
    expect((await proposeSections(replying("not sections"), "Calculus", videos)).namedByAi).toBe(false);
  });

  it("always covers every video exactly once", async () => {
    const result = await proposeSections(replying({}), "Calculus", videos);
    expect(result.sections.flatMap((s) => s.videoIds)).toEqual(videos.map((v) => v.id));
  });
});
