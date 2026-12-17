import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { groupPlanNotes } from "./grouping";
import { ACCOUNT_EXPORT_TEXT, NotesPageView } from "./notes-page-view";

const PLAN = "p1";
const note = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Key idea" }] },
    { type: "paragraph", content: [{ type: "text", text: "<img src=x onerror=alert(1)>" }, { type: "timestamp", attrs: { seconds: 156 } }] },
  ],
};
const groups = groupPlanNotes(
  [{ id: "s1", name: "Vectors", videos: [{ id: "v1", title: "What is a vector", youtube_video_id: "yt1" }] }],
  // 23:30 UTC on 16 December is 17 December in Kolkata.
  [{ video_id: "v1", content: note, updated_at: "2026-12-16T23:30:00Z" }],
);
const render = (status: string, g = groups) =>
  renderToStaticMarkup(createElement(NotesPageView, { plan: { id: PLAN, subject: "Linear Algebra", status }, groups: g, timeZone: "Asia/Kolkata" }));

describe("NotesPageView", () => {
  it("active: the title and timestamps open the video in the hub, at the moment", () => {
    const html = render("active");
    expect(html).toContain('href="/plans/p1/watch/v1"');
    expect(html.match(/href="\/plans\/p1\/watch\/v1\?t=156"/g)).toHaveLength(2); // in the note and in the list below it
    expect(html).not.toContain("youtube.com");
  });

  for (const status of ["paused", "completed"]) {
    it(`${status}: titles and timestamps are plain text, with no links into the hub or to YouTube`, () => {
      const html = render(status);
      expect(html).not.toContain("/watch/");
      expect(html).not.toContain("youtube.com");
      expect(html).toContain("What is a vector");
      expect(html).toContain("02:36");
      if (status === "paused") expect(html).toContain("Resume this plan to open videos");
    });
  }

  it("shows the last edit in the student's timezone, the download, the account export line, and no raw HTML", () => {
    const html = render("paused");
    expect(html).toContain("17 December 2026");
    expect(html).toContain('href="/plans/p1/notes/export"');
    expect(html).toContain("Download notes (Markdown)");
    expect(html).toContain(ACCOUNT_EXPORT_TEXT);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x");
    expect(html).toContain("<h4><span>Key idea</span></h4>");
  });

  it("has an empty state when the plan has no notes", () => {
    expect(render("active", [])).toContain("No notes in this plan yet");
  });
});
