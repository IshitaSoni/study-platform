import { describe, expect, it } from "vitest";
import type { NoteDoc } from "./content";
import { escapeMarkdown, exportFileName, noteToMarkdown, planNotesMarkdown } from "./markdown";

const t = (text: string, ...marks: ("bold" | "italic" | "code")[]) =>
  ({ type: "text", text, ...(marks.length > 0 && { marks: marks.map((type) => ({ type })) }) }) as const;
const p = (...content: unknown[]) => ({ type: "paragraph", content });
const doc = (...content: unknown[]) => ({ type: "doc", content }) as NoteDoc;

describe("noteToMarkdown", () => {
  it("writes headings, marks, breaks and timestamps", () => {
    const note = doc(
      { type: "heading", attrs: { level: 2 }, content: [t("Idea")] },
      { type: "heading", attrs: { level: 3 }, content: [t("Detail")] },
      p(t("plain "), t("bold", "bold"), t(" "), t("both", "bold", "italic"), { type: "hardBreak" }, t("x = 1", "code")),
      p(t("see "), { type: "timestamp", attrs: { seconds: 195 } }),
    );
    expect(noteToMarkdown(note, "abc")).toBe(
      [
        "#### Idea",
        "##### Detail",
        "plain **bold** ***both***  \n`x = 1`",
        "see [03:15](https://www.youtube.com/watch?v=abc&t=195s)",
      ].join("\n\n"),
    );
  });

  it("writes nested and numbered lists", () => {
    const item = (...content: unknown[]) => ({ type: "listItem", content });
    const note = doc(
      { type: "bulletList", content: [item(p(t("a")), { type: "orderedList", attrs: { start: 3 }, content: [item(p(t("b"))), item(p(t("c")))] })] },
    );
    expect(noteToMarkdown(note, "abc")).toBe("- a\n  3. b\n  4. c");
  });

  it("fences code blocks, longer than any backticks inside", () => {
    expect(noteToMarkdown(doc({ type: "codeBlock", content: [t("a\n```\nb")] }), "abc")).toBe("````\na\n```\nb\n````");
  });

  it("escapes Markdown in plain text, so a note cannot inject links or HTML", () => {
    expect(noteToMarkdown(doc(p(t("[x](javascript:1) <b>*hi*</b> # _u_"))), "abc")).toBe(
      "\\[x\\](javascript:1) \\<b\\>\\*hi\\*\\</b\\> \\# \\_u\\_",
    );
    expect(escapeMarkdown("a|b~c")).toBe("a\\|b\\~c");
  });

  it("keeps backticks inside inline code", () => {
    expect(noteToMarkdown(doc(p(t("a`b", "code"))), "abc")).toBe("``a`b``");
  });

  it("skips empty paragraphs", () => {
    expect(noteToMarkdown(doc(p(), p(t("x")), p()), "abc")).toBe("x");
  });
});

describe("planNotesMarkdown", () => {
  it("lists notes by section and video, leaving out videos without notes", () => {
    const md = planNotesMarkdown({
      subject: "Machine Learning",
      exportedOn: "17 December 2026",
      sections: [
        {
          name: "Basics",
          videos: [
            { title: "Intro", youtubeId: "v1", note: doc(p(t("hello"))) },
            { title: "Empty", youtubeId: "v2", note: doc(p()) },
            { title: "None", youtubeId: "v3", note: null },
          ],
        },
        { name: "Later", videos: [{ title: "Skip", youtubeId: "v4", note: null }] },
      ],
    });
    expect(md).toBe(
      [
        "# Machine Learning: notes",
        "",
        "Exported on 17 December 2026.",
        "",
        "## Basics",
        "",
        "### Intro",
        "",
        "[Watch on YouTube](https://www.youtube.com/watch?v=v1)",
        "",
        "hello",
        "",
      ].join("\n"),
    );
  });

  it("says when there are no notes", () => {
    expect(planNotesMarkdown({ subject: "S", exportedOn: "1 May 2027", sections: [] })).toContain("No notes in this plan yet.");
  });
});

describe("exportFileName", () => {
  it("makes a safe file name", () => {
    expect(exportFileName("Machine Learning: Part 1!")).toBe("notes-machine-learning-part-1.md");
    expect(exportFileName("Café / résumé")).toBe("notes-cafe-resume.md");
    expect(exportFileName("../../etc")).toBe("notes-etc.md");
    expect(exportFileName("日本語")).toBe("notes.md");
  });
});
