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
    expect(parseNote(raw)).toEqual({ ok: false, reason: "invalid" });
  });

  it("refuses a note over the size limit before checking it", () => {
    const big = doc(p(t("a".repeat(MAX_NOTE_BYTES))));
    expect(parseNote(big)).toEqual({ ok: false, reason: "too_large" });
  });

  it("counts the limit in UTF-8 bytes", () => {
    expect(noteBytes("é")).toBe(4); // the quotes plus two bytes
  });

  it("refuses very deep nesting", () => {
    let node: unknown = p(t("x"));
    for (let i = 0; i < 30; i++) node = { type: "bulletList", content: [{ type: "listItem", content: [node] }] };
    expect(parseNote(doc(node))).toEqual({ ok: false, reason: "invalid" });
  });

  it("drops attributes it does not know", () => {
    const result = parseNote(doc({ type: "paragraph", attrs: { style: "color:red" }, content: [t("x")] }));
    expect(result.ok && result.doc.content[0]).toEqual({ type: "paragraph", content: [t("x")] });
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
