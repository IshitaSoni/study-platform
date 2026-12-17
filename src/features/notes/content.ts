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

const mark = z.object({ type: z.enum(["bold", "italic", "code"]) });

const text = z.object({
  type: z.literal("text"),
  text: z.string().min(1),
  marks: z.array(mark).max(3).optional(),
});
const hardBreak = z.object({ type: z.literal("hardBreak") });
const timestamp = z.object({
  type: z.literal("timestamp"),
  attrs: z.object({ seconds: z.number().int().min(0).max(MAX_TIMESTAMP_SECONDS) }),
});
const inline = z.discriminatedUnion("type", [text, hardBreak, timestamp]);
export type NoteInline = z.infer<typeof inline>;

const paragraph = z.object({ type: z.literal("paragraph"), content: z.array(inline).optional() });
const heading = z.object({
  type: z.literal("heading"),
  attrs: z.object({ level: z.union([z.literal(2), z.literal(3)]) }),
  content: z.array(inline).optional(),
});
const codeBlock = z.object({
  type: z.literal("codeBlock"),
  attrs: z.object({ language: z.string().max(40).nullable().optional() }).optional(),
  content: z.array(text.extend({ marks: z.never().optional() })).optional(),
});

export type NoteBlock =
  | z.infer<typeof paragraph>
  | z.infer<typeof heading>
  | z.infer<typeof codeBlock>
  | { type: "bulletList"; content: NoteListItem[] }
  | { type: "orderedList"; attrs?: { start?: number; type?: string | null }; content: NoteListItem[] };
export type NoteListItem = {
  type: "listItem";
  content: NoteBlock[];
};

const block: z.ZodType<NoteBlock> = z.lazy(() =>
  z.discriminatedUnion("type", [paragraph, heading, codeBlock, bulletList, orderedList]),
);
const listItem: z.ZodType<NoteListItem> = z.object({
  type: z.literal("listItem"),
  content: z.array(block).min(1),
});
const bulletList = z.object({ type: z.literal("bulletList"), content: z.array(listItem).min(1) });
const orderedList = z.object({
  type: z.literal("orderedList"),
  attrs: z
    .object({ start: z.number().int().min(0).max(100_000).optional(), type: z.string().max(1).nullable().optional() })
    .optional(),
  content: z.array(listItem).min(1),
});

export const noteDocSchema = z.object({ type: z.literal("doc"), content: z.array(block) });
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
  | { ok: false; reason: "too_large" | "invalid" };

/** Checks a note from the browser: size and depth first (cheap), then the schema. */
export function parseNote(raw: unknown): ParsedNote {
  if (noteBytes(raw) > MAX_NOTE_BYTES) return { ok: false, reason: "too_large" };
  if (nestingDepth(raw) > MAX_NOTE_DEPTH) return { ok: false, reason: "invalid" };
  const parsed = noteDocSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  return { ok: true, doc: parsed.data, timestamps: noteTimestamps(parsed.data) };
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
