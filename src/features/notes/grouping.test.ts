import { describe, expect, it } from "vitest";
import { groupPlanNotes, noteCount } from "./grouping";

const p = (text: string, seconds?: number) => ({
  type: "paragraph",
  content: [{ type: "text", text }, ...(seconds === undefined ? [] : [{ type: "timestamp", attrs: { seconds } }])],
});
const doc = (...content: unknown[]) => ({ type: "doc", content });
const video = (id: string) => ({ id, title: `Video ${id}`, youtube_video_id: `yt-${id}` });
const note = (videoId: string, content: unknown, updated_at = "2026-12-17T10:00:00Z") => ({ video_id: videoId, content, updated_at });

const sections = [
  { id: "s1", name: "Basics", videos: [video("a"), video("b"), video("c")] },
  { id: "s2", name: "Middle", videos: [video("d")] },
  { id: "s3", name: "Later", videos: [video("e"), video("f")] },
];

describe("groupPlanNotes", () => {
  it("keeps plan order, whatever order the notes arrive in", () => {
    const groups = groupPlanNotes(sections, [note("f", doc(p("f"))), note("a", doc(p("a"))), note("e", doc(p("e"))), note("c", doc(p("c")))]);
    expect(groups.map((g) => [g.name, g.notes.map((n) => n.videoId)])).toEqual([
      ["Basics", ["a", "c"]],
      ["Later", ["e", "f"]],
    ]);
    expect(noteCount(groups)).toBe(4);
  });

  it("skips videos without a note, empty notes, notes for videos not in the plan, and stored content that fails the schema", () => {
    const groups = groupPlanNotes(sections, [
      note("a", doc(p(""))),
      note("b", doc({ type: "paragraph" })),
      note("zz", doc(p("not in plan"))),
      note("c", { type: "doc", content: [{ type: "image", attrs: { src: "x" } }] }),
      note("d", "<p>raw html</p>"),
    ]);
    expect(groups).toEqual([]);
  });

  it("keeps a note that has only a timestamp", () => {
    const groups = groupPlanNotes(sections, [note("b", doc({ type: "paragraph", content: [{ type: "timestamp", attrs: { seconds: 61 } }] }))]);
    expect(groups[0].notes[0]).toMatchObject({ videoId: "b", timestamps: [61] });
  });

  it("gives each note its title, YouTube id, last edit and timestamps (each once, earliest first)", () => {
    const [group] = groupPlanNotes(sections, [note("b", doc(p("x", 300), p("y", 61), p("z", 300)), "2026-12-16T23:30:00Z")]);
    expect(group).toMatchObject({ sectionId: "s1", name: "Basics" });
    expect(group.notes[0]).toMatchObject({
      videoId: "b",
      title: "Video b",
      youtubeId: "yt-b",
      updatedAt: "2026-12-16T23:30:00Z",
      timestamps: [61, 300],
    });
  });

  it("shows a video listed in two sections once, under the first", () => {
    const twice = [
      { id: "s1", name: "One", videos: [video("a")] },
      { id: "s2", name: "Two", videos: [video("a"), video("b")] },
    ];
    const groups = groupPlanNotes(twice, [note("a", doc(p("a"))), note("b", doc(p("b")))]);
    expect(groups.map((g) => [g.name, g.notes.map((n) => n.videoId)])).toEqual([
      ["One", ["a"]],
      ["Two", ["b"]],
    ]);
  });
});
