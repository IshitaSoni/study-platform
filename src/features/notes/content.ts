import { z } from "zod";

/**
 * A note is a Tiptap document stored as JSON. Only the basic formatting the editor offers
 * is accepted: paragraphs, headings (levels 2 and 3), bullet and numbered lists, inline code
 * and code blocks, bold and italic, line breaks, and video timestamps. Anything else is
 * refused, so the server never stores or renders markup it does not know. Pure.
 */

/** Largest note, as UTF-8 bytes of its JSON. About 15,000 words of plain text. */
export const MAX_NOTE_BYTES = 100_000;
/** Deepest nesting accepted (lists inside lists); checked before the schema runs. */
export const MAX_NOTE_DEPTH = 24;
/** Longest video position a timestamp can point to (24 hours). */
export const MAX_TIMESTAMP_SECONDS = 24 * 60 * 60;

export const NOTE_TOO_LARGE_MESSAGE =
  "This note is too long to save. Notes can be up to about 100 KB each; move some of it to another video's notes.";

/*
 * Every object is strict: an unknown key (a node, mark or attribute the editor does not
 * produce) is refused, not dropped. The attributes allowed are exactly the ones the editor
 * writes, including its defaults (a numbered list's `type: null`, a code block's
 * `language: null`). There is no link mark: the only links are timestamps, whose target is
 * built from `seconds` when shown, so a note cannot carry a URL.
 */
const mark = z.strictObject({ type: z.enum(["bold", "italic", "code"]) });

const text = z.strictObject({
  type: z.literal("text"),
  text: z.string().min(1),
  marks: z.array(mark).max(3).optional(),
});
const hardBreak = z.strictObject({ type: z.literal("hardBreak") });
const timestamp = z.strictObject({
  type: z.literal("timestamp"),
  attrs: z.strictObject({ seconds: z.number().int().min(0).max(MAX_TIMESTAMP_SECONDS) }),
});
const inline = z.discriminatedUnion("type", [text, hardBreak, timestamp]);
export type NoteInline = z.infer<typeof inline>;

const paragraph = z.strictObject({ type: z.literal("paragraph"), content: z.array(inline).optional() });
const heading = z.strictObject({
  type: z.literal("heading"),
  attrs: z.strictObject({ level: z.union([z.literal(2), z.literal(3)]) }),
  content: z.array(inline).optional(),
});
const codeBlock = z.strictObject({
  type: z.literal("codeBlock"),
  attrs: z.strictObject({ language: z.null() }).optional(),
  // Code blocks hold plain text only.
  content: z.array(z.strictObject({ type: z.literal("text"), text: z.string().min(1) })).optional(),
});

export type NoteBlock =
  | z.infer<typeof paragraph>
  | z.infer<typeof heading>
  | z.infer<typeof codeBlock>
  | { type: "bulletList"; content: NoteListItem[] }
  | { type: "orderedList"; attrs?: { start?: number; type?: null }; content: NoteListItem[] };
export type NoteListItem = {
  type: "listItem";
  content: NoteBlock[];
};

const block: z.ZodType<NoteBlock> = z.lazy(() =>
  z.discriminatedUnion("type", [paragraph, heading, codeBlock, bulletList, orderedList]),
);
const listItem: z.ZodType<NoteListItem> = z.strictObject({
  type: z.literal("listItem"),
  content: z.array(block).min(1),
});
const bulletList = z.strictObject({ type: z.literal("bulletList"), content: z.array(listItem).min(1) });
const orderedList = z.strictObject({
  type: z.literal("orderedList"),
  attrs: z
    .strictObject({ start: z.number().int().min(0).max(100_000).optional(), type: z.null().optional() })
    .optional(),
  content: z.array(listItem).min(1),
});

export const noteDocSchema = z.strictObject({ type: z.literal("doc"), content: z.array(block) });
export type NoteDoc = z.infer<typeof noteDocSchema>;

export const EMPTY_NOTE: NoteDoc = { type: "doc", content: [{ type: "paragraph" }] };

/** UTF-8 size of a note's JSON, as stored. */
export function noteBytes(doc: unknown): number {
  return new TextEncoder().encode(JSON.stringify(doc) ?? "").length;
}

/** How deeply objects and arrays are nested, stopping early once past `limit`. */
export function nestingDepth(value: unknown, limit = MAX_NOTE_DEPTH): number {
  let deepest = 0;
  const walk = (node: unknown, depth: number) => {
    if (node === null || typeof node !== "object") return;
    deepest = Math.max(deepest, depth);
    if (depth > limit) return;
    for (const child of Object.values(node)) walk(child, depth + 1);
  };
  walk(value, 1);
  return deepest;
}

export type ParsedNote =
  | { ok: true; doc: NoteDoc; timestamps: number[] }
  | { ok: false; reason: "too_large" | "invalid"; /** Where it failed, for the server log; never note text. */ where?: string };

/** Checks a note: size and depth first (cheap), then the schema. */
export function parseNote(raw: unknown): ParsedNote {
  if (noteBytes(raw) > MAX_NOTE_BYTES) return { ok: false, reason: "too_large" };
  if (nestingDepth(raw) > MAX_NOTE_DEPTH) return { ok: false, reason: "invalid", where: "too deeply nested" };
  const parsed = noteDocSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid", where: issueLocation(raw, parsed.error.issues[0]) };
  return { ok: true, doc: parsed.data, timestamps: noteTimestamps(parsed.data) };
}

/**
 * Checks a note sent as a JSON string, which is how the editor sends it: the editor's
 * attribute objects have no prototype, and server actions do not pass such objects through,
 * so the browser serialises the note itself.
 */
export function parseNoteJson(json: unknown): ParsedNote {
  if (typeof json !== "string") return { ok: false, reason: "invalid", where: "not a JSON string" };
  if (new TextEncoder().encode(json).length > MAX_NOTE_BYTES) return { ok: false, reason: "too_large" };
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { ok: false, reason: "invalid", where: "not valid JSON" };
  }
  return parseNote(raw);
}

/** Keys that may appear in a log line; anything else is shown as "?", since keys come from the browser. */
const LOGGABLE_KEYS = new Set(["content", "attrs", "marks", "type", "text", "level", "seconds", "start", "language"]);
/** Node and mark names that may appear in a log line. */
const LOGGABLE_TYPES = new Set([
  "doc", "paragraph", "heading", "codeBlock", "bulletList", "orderedList", "listItem",
  "text", "hardBreak", "timestamp", "bold", "italic", "code",
]);

/**
 * Where a note failed validation, as node and mark types and attribute names only, for
 * example "doc > heading.attrs.level (invalid_union)". Never includes note text; names that
 * are not on the allowlists above are shown as "?", since the browser could put anything there.
 */
export function issueLocation(raw: unknown, issue: { path: PropertyKey[]; code: string } | undefined): string {
  if (!issue) return "unknown";
  const parts: string[] = [];
  let node: unknown = raw;
  let label = typeName(raw);
  for (const key of issue.path) {
    if (typeof key === "number") {
      node = Array.isArray(node) ? node[key] : undefined;
      parts.push(label);
      label = typeName(node);
      continue;
    }
    const name = typeof key === "string" && LOGGABLE_KEYS.has(key) ? key : "?";
    if (name !== "content" && name !== "marks") label = `${label}.${name}`;
    node = node && typeof node === "object" ? (node as Record<string, unknown>)[key as string] : undefined;
  }
  parts.push(label);
  return `${parts.join(" > ")} (${issue.code})`;
}

function typeName(node: unknown): string {
  const type = node && typeof node === "object" ? (node as { type?: unknown }).type : undefined;
  return typeof type === "string" && LOGGABLE_TYPES.has(type) ? type : "?";
}

/** A stored note, or null if it is not a valid note (it is then shown as empty, never as raw data). */
export function readNote(stored: unknown): NoteDoc | null {
  const parsed = noteDocSchema.safeParse(stored);
  return parsed.success ? parsed.data : null;
}

/** Every timestamp in a note, in order, each once. */
export function noteTimestamps(doc: NoteDoc): number[] {
  const found = new Set<number>();
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const n = node as { type?: string; attrs?: { seconds?: number }; content?: unknown[] };
    if (n.type === "timestamp" && typeof n.attrs?.seconds === "number") found.add(n.attrs.seconds);
    n.content?.forEach(walk);
  };
  walk(doc);
  return [...found].sort((a, b) => a - b);
}

/** Whether a note has no text and no timestamps. */
export function isEmptyNote(doc: NoteDoc): boolean {
  const hasContent = (node: unknown): boolean => {
    if (!node || typeof node !== "object") return false;
    const n = node as { type?: string; text?: string; content?: unknown[] };
    if (n.type === "timestamp") return true;
    if (n.type === "text") return (n.text ?? "").trim().length > 0;
    return (n.content ?? []).some(hasContent);
  };
  return !hasContent(doc);
}

/** A timestamp as mm:ss ("03:05"), or h:mm:ss from one hour on ("1:02:03"). */
export function formatNoteTimestamp(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${m}:${s}` : `${m}:${s}`;
}
