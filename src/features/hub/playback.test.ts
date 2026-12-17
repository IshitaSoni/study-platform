import { describe, expect, it } from "vitest";
import {
  completes,
  hubEntry,
  neighbours,
  nextUnfinished,
  resumeAt,
  SAVE_EVERY_SECONDS,
  shouldSavePosition,
  sidebar,
  studyOrder,
  watchHref,
  type HubSection,
} from "./playback";

const sections: HubSection[] = [
  { id: "s1", name: "Basics", videoIds: ["a", "b"] },
  { id: "s2", name: "More", videoIds: ["c", "d"] },
  { id: "s3", name: "Empty", videoIds: [] },
];
const order = studyOrder(sections);

describe("studyOrder", () => {
  it("lists videos section by section", () => {
    expect(order).toEqual(["a", "b", "c", "d"]);
  });

  it("keeps a repeated video once, at its first place", () => {
    expect(studyOrder([{ id: "x", name: "X", videoIds: ["a", "b", "a"] }])).toEqual(["a", "b"]);
  });
});

describe("neighbours", () => {
  it("gives previous and next across sections", () => {
    expect(neighbours(order, "b")).toEqual({ previous: "a", next: "c", index: 2, total: 4 });
  });

  it("has no previous for the first video and no next for the last", () => {
    expect(neighbours(order, "a")?.previous).toBeNull();
    expect(neighbours(order, "d")?.next).toBeNull();
  });

  it("is null for a video that is not in the plan", () => {
    expect(neighbours(order, "zzz")).toBeNull();
  });
});

describe("nextUnfinished", () => {
  it("skips done videos after this one", () => {
    expect(nextUnfinished(order, "a", new Set(["b"]))).toBe("c");
  });

  it("wraps to an earlier video that was skipped", () => {
    expect(nextUnfinished(order, "c", new Set(["b", "c", "d"]))).toBe("a");
  });

  it("does not return the current video", () => {
    expect(nextUnfinished(order, "b", new Set(["a", "c", "d"]))).toBeNull();
  });

  it("is null when everything is done", () => {
    expect(nextUnfinished(order, "d", new Set(order))).toBeNull();
  });
});

describe("resumeAt", () => {
  it("resumes from the saved position", () => {
    expect(resumeAt(245.7, 600)).toBe(245);
  });

  it("starts from the beginning when the position is near the start", () => {
    expect(resumeAt(0, 600)).toBe(0);
    expect(resumeAt(4, 600)).toBe(0);
    expect(resumeAt(5, 600)).toBe(5);
  });

  it("starts from the beginning when the position is near the end", () => {
    expect(resumeAt(584, 600)).toBe(584);
    expect(resumeAt(585, 600)).toBe(0);
    expect(resumeAt(700, 600)).toBe(0);
  });

  it("resumes when the duration is unknown", () => {
    expect(resumeAt(300, 0)).toBe(300);
  });

  it("ignores a broken value", () => {
    expect(resumeAt(Number.NaN, 600)).toBe(0);
  });
});

describe("shouldSavePosition", () => {
  it("while playing, saves only after the position has moved far enough", () => {
    expect(shouldSavePosition("playing", 10 + SAVE_EVERY_SECONDS - 1, 10)).toBe(false);
    expect(shouldSavePosition("playing", 10 + SAVE_EVERY_SECONDS, 10)).toBe(true);
  });

  it("saves after seeking backwards too", () => {
    expect(shouldSavePosition("playing", 10, 300)).toBe(true);
  });

  it("on pause or leaving, saves any change", () => {
    expect(shouldSavePosition("paused", 101, 100)).toBe(true);
    expect(shouldSavePosition("leaving", 101, 100)).toBe(true);
    expect(shouldSavePosition("paused", 100.4, 100)).toBe(false);
  });

  it("does not save the position when the video ends (completion is saved instead)", () => {
    expect(shouldSavePosition("ended", 600, 0)).toBe(false);
  });

  it("ignores broken values", () => {
    expect(shouldSavePosition("paused", Number.NaN, 0)).toBe(false);
    expect(shouldSavePosition("paused", -3, 0)).toBe(false);
  });
});

describe("completes", () => {
  it("the button and reaching the end both mark a video done", () => {
    expect(completes("button", false)).toBe(true);
    expect(completes("ended", false)).toBe(true);
  });

  it("a video already done is not marked again", () => {
    expect(completes("button", true)).toBe(false);
    expect(completes("ended", true)).toBe(false);
  });
});

describe("sidebar", () => {
  it("marks done and current videos and counts each section", () => {
    const result = sidebar(sections, new Set(["a", "c"]), "c");
    expect(result.map((s) => [s.name, s.done, s.total, s.open])).toEqual([
      ["Basics", 1, 2, false],
      ["More", 1, 2, true],
      ["Empty", 0, 0, false],
    ]);
    expect(result[1].videos).toEqual([
      { id: "c", done: true, current: true },
      { id: "d", done: false, current: false },
    ]);
  });
});

describe("hubEntry", () => {
  it("opens a video of an active plan", () => {
    expect(hubEntry(null, order, "b")).toEqual({ kind: "open" });
  });

  it("redirects when the plan is not active, even for a video that is not in it", () => {
    expect(hubEntry("/plans/p", order, "b")).toEqual({ kind: "redirect", to: "/plans/p" });
    expect(hubEntry("/plans/p", order, "zzz")).toEqual({ kind: "redirect", to: "/plans/p" });
  });

  it("is a 404 for a video that is not in the plan", () => {
    expect(hubEntry(null, order, "zzz")).toEqual({ kind: "not_found" });
  });
});

describe("watchHref", () => {
  it("links to the hub page for a video of a plan", () => {
    expect(watchHref("p1", "v1")).toBe("/plans/p1/watch/v1");
  });
});

describe("timestamp links into the hub", () => {
  it("adds the start time in whole seconds", async () => {
    const { watchAtHref } = await import("./playback");
    expect(watchAtHref("p1", "v1", 156.9)).toBe("/plans/p1/watch/v1?t=156");
    expect(watchAtHref("p1", "v1", -3)).toBe("/plans/p1/watch/v1?t=0");
  });

  it("reads ?t= only as whole seconds within the video", async () => {
    const { startFromQuery } = await import("./playback");
    expect(startFromQuery("156", 600)).toBe(156);
    expect(startFromQuery("0", 600)).toBe(0);
    expect(startFromQuery("600", 600)).toBeNull();
    for (const bad of [undefined, "", "1.5", "-1", "12s", "abc", "1234567"]) expect(startFromQuery(bad, 600)).toBeNull();
    expect(startFromQuery(["1", "2"], 600)).toBeNull();
    expect(startFromQuery("90000", 0)).toBe(90000);
  });
});
