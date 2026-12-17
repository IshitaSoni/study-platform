import { describe, expect, it } from "vitest";
import {
  EMPTY_NOTE,
  MAX_NOTE_BYTES,
  formatNoteTimestamp,
  isEmptyNote,
  nestingDepth,
  noteBytes,
  noteTimestamps,
  parseNote,
  parseNoteJson,
  readNote,
  type NoteDoc,
} from "./content";

const p = (...content: unknown[]) => ({ type: "paragraph", content });
const t = (text: string, marks?: string[]) => ({ type: "text", text, ...(marks && { marks: marks.map((type) => ({ type })) }) });
const ts = (seconds: number) => ({ type: "timestamp", attrs: { seconds } });
const doc = (...content: unknown[]) => ({ type: "doc", content });

const rich = doc(
  { type: "heading", attrs: { level: 2 }, content: [t("Gradient descent")] },
  p(t("Learning rate ", ["bold"]), t("matters", ["italic", "bold"]), { type: "hardBreak" }, ts(195)),
  { type: "bulletList", content: [{ type: "listItem", content: [p(t("step "), ts(60))] }] },
  {
    type: "orderedList",
    attrs: { start: 1, type: null },
    content: [
      {
        type: "listItem",
        content: [p(t("outer")), { type: "bulletList", content: [{ type: "listItem", content: [p(t("inner"))] }] }],
      },
    ],
  },
  { type: "codeBlock", attrs: { language: null }, content: [t("x = x - lr * grad")] },
  p(t("inline", ["code"])),
);

describe("parseNote", () => {
  it("accepts the editor's basic formatting and timestamps", () => {
    const result = parseNote(rich);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.timestamps).toEqual([60, 195]);
  });

  it("accepts an empty note", () => {
    expect(parseNote(EMPTY_NOTE).ok).toBe(true);
  });

  it.each([
    ["an unknown node", doc({ type: "image", attrs: { src: "https://x" } })],
    ["an unknown mark", doc(p({ type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }))],
    ["a level 1 heading", doc({ type: "heading", attrs: { level: 1 }, content: [t("x")] })],
    ["a negative timestamp", doc(p(ts(-1)))],
    ["a timestamp past 24 hours", doc(p(ts(86_401)))],
    ["a fractional timestamp", doc(p(ts(1.5)))],
    ["empty text", doc(p({ type: "text", text: "" }))],
    ["a list with no items", doc({ type: "bulletList", content: [] })],
    ["a block inside text", doc(p(p(t("x"))))],
    ["not a document", { type: "paragraph" }],
    ["a string", "hello"],
    ["null", null],
  ])("refuses %s", (_, raw) => {
    expect(parseNote(raw)).toMatchObject({ ok: false, reason: "invalid" });
  });

  it("refuses a note over the size limit before checking it", () => {
    const big = doc(p(t("a".repeat(MAX_NOTE_BYTES))));
    expect(parseNote(big)).toMatchObject({ ok: false, reason: "too_large" });
  });

  it("counts the limit in UTF-8 bytes", () => {
    expect(noteBytes("é")).toBe(4); // the quotes plus two bytes
  });

  it("refuses very deep nesting", () => {
    let node: unknown = p(t("x"));
    for (let i = 0; i < 30; i++) node = { type: "bulletList", content: [{ type: "listItem", content: [node] }] };
    expect(parseNote(doc(node))).toMatchObject({ ok: false, reason: "invalid" });
  });

  it.each([
    ["an unknown attribute on a paragraph", doc({ type: "paragraph", attrs: { style: "color:red" }, content: [t("x")] })],
    ["an extra heading attribute", doc({ type: "heading", attrs: { level: 2, id: "x" }, content: [t("x")] })],
    ["a heading without a level", doc({ type: "heading", content: [t("x")] })],
    ["a code block language", doc({ type: "codeBlock", attrs: { language: "js" }, content: [t("x")] })],
    ["marks inside a code block", doc({ type: "codeBlock", content: [t("x", ["bold"])] })],
    ["an unknown key on a text node", doc(p({ type: "text", text: "x", href: "https://evil.example" }))],
    ["attributes on a mark", doc(p({ type: "text", text: "x", marks: [{ type: "bold", attrs: { href: "x" } }] }))],
    ["an unknown key on the document", { type: "doc", content: [], script: "x" }],
  ])("refuses %s", (_, raw) => {
    expect(parseNote(raw)).toMatchObject({ ok: false, reason: "invalid" });
  });

  it.each([
    ["an image", doc({ type: "image", attrs: { src: "https://evil.example/x.png" } })],
    ["a raw HTML node", doc({ type: "html", content: "<script>alert(1)</script>" })],
    ["an iframe", doc({ type: "iframe", attrs: { src: "https://evil.example" } })],
    ["a blockquote", doc({ type: "blockquote", content: [p(t("x"))] })],
  ])("refuses a disallowed node: %s", (_, raw) => {
    expect(parseNote(raw)).toMatchObject({ ok: false, reason: "invalid" });
  });

  it.each([
    ["an external link mark", { type: "link", attrs: { href: "https://evil.example" } }],
    ["a javascript: link mark", { type: "link", attrs: { href: "javascript:alert(1)" } }],
  ])("refuses %s", (_, mark) => {
    expect(parseNote(doc(p({ type: "text", text: "click", marks: [mark] })))).toMatchObject({ ok: false, reason: "invalid" });
  });

  it.each([
    ["an href on a timestamp", { type: "timestamp", attrs: { seconds: 5, href: "javascript:alert(1)" } }],
    ["a timestamp with a text target", { type: "timestamp", attrs: { seconds: "javascript:alert(1)" } }],
  ])("refuses %s", (_, node) => {
    expect(parseNote(doc(p(node)))).toMatchObject({ ok: false, reason: "invalid" });
  });
});

describe("parseNoteJson", () => {
  it("parses a note sent as a JSON string", () => {
    const result = parseNoteJson(JSON.stringify(rich));
    expect(result.ok).toBe(true);
  });

  it("refuses anything but a string, broken JSON, and a string over the limit", () => {
    expect(parseNoteJson(rich)).toMatchObject({ ok: false, reason: "invalid", where: "not a JSON string" });
    expect(parseNoteJson("{not json")).toMatchObject({ ok: false, reason: "invalid", where: "not valid JSON" });
    expect(parseNoteJson("x".repeat(MAX_NOTE_BYTES + 1))).toMatchObject({ ok: false, reason: "too_large" });
  });
});

describe("issueLocation (for the server log)", () => {
  it("names the node and attribute that failed, never the text", () => {
    const secret = "my private note text";
    const bad = doc(p(t(secret)), { type: "heading", attrs: { level: 7 }, content: [t(secret)] });
    const result = parseNote(bad);
    expect(result).toMatchObject({ ok: false, where: expect.stringMatching(/^doc > heading\.attrs\.level \(/) });
    expect(JSON.stringify(result)).not.toContain(secret);
  });

  it("shows unknown node types and keys from the browser as ?", () => {
    const result = parseNote(doc({ type: "secret-text-here", attrs: {} }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.where).toMatch(/^doc > \?/);
      expect(result.where).not.toContain("secret-text-here");
    }
    const key = parseNote(doc({ type: "paragraph", "typed-by-student": 1 }));
    expect(!key.ok && key.where).not.toContain("typed-by-student");
  });
});

describe("nestingDepth", () => {
  it("counts objects and arrays", () => {
    expect(nestingDepth({ a: [{ b: 1 }] })).toBe(3);
    expect(nestingDepth("x")).toBe(0);
  });
});

describe("readNote", () => {
  it("returns a stored note, or null for anything that is not a valid note", () => {
    expect(readNote(rich)).not.toBeNull();
    expect(readNote({})).toBeNull();
  });
});

describe("noteTimestamps", () => {
  it("lists each timestamp once, in order", () => {
    expect(noteTimestamps(doc(p(ts(90), ts(5)), p(ts(90))) as NoteDoc)).toEqual([5, 90]);
  });
});

describe("isEmptyNote", () => {
  it("is empty with no text, or only spaces", () => {
    expect(isEmptyNote(EMPTY_NOTE)).toBe(true);
    expect(isEmptyNote(doc(p(t("   "))) as NoteDoc)).toBe(true);
  });

  it("is not empty with text or a timestamp", () => {
    expect(isEmptyNote(doc(p(t("x"))) as NoteDoc)).toBe(false);
    expect(isEmptyNote(doc(p(ts(3))) as NoteDoc)).toBe(false);
  });
});

describe("formatNoteTimestamp", () => {
  it("formats as mm:ss", () => {
    expect(formatNoteTimestamp(0)).toBe("00:00");
    expect(formatNoteTimestamp(65)).toBe("01:05");
    expect(formatNoteTimestamp(3599.9)).toBe("59:59");
  });

  it("adds hours from one hour on", () => {
    expect(formatNoteTimestamp(3723)).toBe("1:02:03");
  });
});
