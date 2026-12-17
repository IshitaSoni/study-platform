import { describe, expect, it } from "vitest";
import type { NoteDoc } from "./content";
import { groupPlanNotes } from "./grouping";
import { escapeMarkdown, exportFileName, noteToMarkdown, planNotesMarkdown, youtubeWatchUrl } from "./markdown";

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

describe("noteToMarkdown, one node at a time", () => {
  const cases: [string, NoteDoc, string][] = [
    ["paragraph", doc(p(t("plain"))), "plain"],
    ["heading level 2", doc({ type: "heading", attrs: { level: 2 }, content: [t("H")] }), "#### H"],
    ["heading level 3", doc({ type: "heading", attrs: { level: 3 }, content: [t("H")] }), "##### H"],
    ["bold", doc(p(t("b", "bold"))), "**b**"],
    ["italic", doc(p(t("i", "italic"))), "*i*"],
    ["inline code", doc(p(t("x()", "code"))), "`x()`"],
    ["hard break", doc(p(t("a"), { type: "hardBreak" }, t("b"))), "a  \nb"],
    ["timestamp", doc(p({ type: "timestamp", attrs: { seconds: 156 } })), "[02:36](https://www.youtube.com/watch?v=ID&t=156s)"],
    ["timestamp over an hour", doc(p({ type: "timestamp", attrs: { seconds: 3725 } })), "[1:02:05](https://www.youtube.com/watch?v=ID&t=3725s)"],
    [
      "bullet list",
      doc({ type: "bulletList", content: [{ type: "listItem", content: [p(t("a"))] }, { type: "listItem", content: [p(t("b"))] }] }),
      "- a\n- b",
    ],
    ["numbered list", doc({ type: "orderedList", attrs: { start: 1, type: null }, content: [{ type: "listItem", content: [p(t("a"))] }] }), "1. a"],
    ["code block", doc({ type: "codeBlock", attrs: { language: null }, content: [t("let x = 1;\nx++")] }), "```\nlet x = 1;\nx++\n```"],
    ["empty code block", doc({ type: "codeBlock" }), "```\n\n```"],
  ];
  it.each(cases)("%s", (_, note, expected) => {
    expect(noteToMarkdown(note, "ID")).toBe(expected);
  });

  it("does not escape text inside code, which Markdown shows as written", () => {
    expect(noteToMarkdown(doc({ type: "codeBlock", content: [t("<b>*x*</b> [a](b)")] }), "ID")).toBe("```\n<b>*x*</b> [a](b)\n```");
  });

  it("escapes a YouTube id in links", () => {
    expect(youtubeWatchUrl("a&b c")).toBe("https://www.youtube.com/watch?v=a%26b%20c");
    expect(youtubeWatchUrl("ID", 156)).toBe("https://www.youtube.com/watch?v=ID&t=156s");
  });
});

describe("planNotesMarkdown", () => {
  const video = (id: string, title = `Video ${id}`) => ({ id, title, youtube_video_id: `yt${id}` });
  const sections = [
    { id: "s1", name: "Basics", videos: [video("1", "Intro"), video("2", "Empty"), video("3", "None")] },
    { id: "s2", name: "Later", videos: [video("4", "Skip")] },
    { id: "s3", name: "End [final]", videos: [video("5", "Wrap *up*")] },
  ];

  it("writes the plan title, then sections, videos and notes in plan order, without videos that have no note", () => {
    const groups = groupPlanNotes(sections, [
      { video_id: "5", content: doc(p(t("bye"), { type: "timestamp", attrs: { seconds: 156 } })), updated_at: "2026-12-17T00:00:00Z" },
      { video_id: "2", content: doc(p()), updated_at: "2026-12-17T00:00:00Z" },
      { video_id: "1", content: doc(p(t("hello"))), updated_at: "2026-12-17T00:00:00Z" },
    ]);
    const md = planNotesMarkdown({ title: "Machine Learning", exportedOn: "17 December 2026", groups });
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
        "[Watch on YouTube](https://www.youtube.com/watch?v=yt1)",
        "",
        "hello",
        "",
        "## End \\[final\\]",
        "",
        "### Wrap \\*up\\*",
        "",
        "[Watch on YouTube](https://www.youtube.com/watch?v=yt5)",
        "",
        "bye[02:36](https://www.youtube.com/watch?v=yt5&t=156s)",
        "",
      ].join("\n"),
    );
  });

  it("escapes the plan title", () => {
    expect(planNotesMarkdown({ title: "<script>x</script>", exportedOn: "1 May 2027", groups: [] })).toContain(
      "# \\<script\\>x\\</script\\>: notes",
    );
  });

  it("says when there are no notes", () => {
    expect(planNotesMarkdown({ title: "S", exportedOn: "1 May 2027", groups: [] })).toContain("No notes in this plan yet.");
  });
});

describe("exportFileName", () => {
  it("keeps only letters, digits, spaces, dots, underscores and hyphens", () => {
    expect(exportFileName("Machine Learning: Part 1!")).toBe("Machine Learning Part 1 notes.md");
    expect(exportFileName("Node.js_basics - v2")).toBe("Node.js_basics - v2 notes.md");
    expect(exportFileName('a"b;c\r\nContent-Type: x')).toBe("abcContent-Type x notes.md");
  });

  it("drops accents and removes other scripts", () => {
    expect(exportFileName("Café / résumé")).toBe("Cafe resume notes.md");
    expect(exportFileName("日本語")).toBe("notes.md");
  });

  it("cannot climb folders or hide the file, and is not too long", () => {
    expect(exportFileName("../../etc")).toBe("etc notes.md");
    expect(exportFileName("   ...   ")).toBe("notes.md");
    expect(exportFileName("x".repeat(200))).toBe(`${"x".repeat(80)} notes.md`);
  });
});
