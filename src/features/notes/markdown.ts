import { formatNoteTimestamp, type NoteBlock, type NoteDoc, type NoteInline } from "./content";
import type { NoteGroup } from "./grouping";

/**
 * Notes as Markdown, for export. Pure. Timestamps become links to that moment of the video
 * on YouTube; note headings sit below the video's heading (### video, #### and ##### note).
 */

const watchAt = (youtubeId: string, seconds: number) =>
  `https://www.youtube.com/watch?v=${encodeURIComponent(youtubeId)}&t=${seconds}s`;

/** Escapes characters that would otherwise turn plain text into Markdown. */
export function escapeMarkdown(text: string): string {
  return text.replace(/([\\`*_[\]<>#|~])/g, "\\$1");
}

function codeSpan(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  const pad = text.startsWith("`") || text.endsWith("`") ? " " : "";
  return `${fence}${pad}${text}${pad}${fence}`;
}

function inline(nodes: NoteInline[] | undefined, youtubeId: string): string {
  return (nodes ?? [])
    .map((node) => {
      if (node.type === "hardBreak") return "  \n";
      if (node.type === "timestamp") {
        return `[${formatNoteTimestamp(node.attrs.seconds)}](${watchAt(youtubeId, node.attrs.seconds)})`;
      }
      const types = new Set((node.marks ?? []).map((m) => m.type));
      let out = types.has("code") ? codeSpan(node.text) : escapeMarkdown(node.text);
      if (types.has("italic")) out = `*${out}*`;
      if (types.has("bold")) out = `**${out}**`;
      return out;
    })
    .join("");
}

function blocks(content: NoteBlock[], youtubeId: string, indent: string): string[] {
  return content.map((block) => {
    switch (block.type) {
      case "paragraph":
        return indent + inline(block.content, youtubeId);
      case "heading":
        return `${indent}${block.attrs.level === 2 ? "####" : "#####"} ${inline(block.content, youtubeId)}`;
      case "codeBlock": {
        const code = (block.content ?? []).map((t) => t.text).join("");
        const fence = "`".repeat(Math.max(3, ...(code.match(/`+/g) ?? []).map((run) => run.length + 1)));
        return [fence, ...code.split("\n"), fence].map((line) => indent + line).join("\n");
      }
      case "bulletList":
      case "orderedList": {
        const start = block.type === "orderedList" ? (block.attrs?.start ?? 1) : 0;
        return block.content
          .map((item, i) => {
            const marker = block.type === "orderedList" ? `${start + i}. ` : "- ";
            const inner = blocks(item.content, youtubeId, indent + " ".repeat(marker.length));
            // The first block starts on the marker's line.
            inner[0] = indent + marker + inner[0].slice(indent.length + marker.length);
            return inner.join("\n");
          })
          .join("\n");
      }
    }
  });
}

/** One note as Markdown (without the video's heading). */
export function noteToMarkdown(doc: NoteDoc, youtubeId: string): string {
  return blocks(doc.content, youtubeId, "")
    .filter((b) => b.trim().length > 0)
    .join("\n\n");
}

/** The video's YouTube page, optionally at a moment: https://www.youtube.com/watch?v=ID&t=156s */
export const youtubeWatchUrl = (youtubeId: string, seconds?: number) =>
  seconds === undefined ? `https://www.youtube.com/watch?v=${encodeURIComponent(youtubeId)}` : watchAt(youtubeId, seconds);

/**
 * All of a plan's notes as one Markdown file: the plan title, then each section, video and
 * note, in plan order (see groupPlanNotes, which already leaves out videos without notes).
 */
export function planNotesMarkdown(input: { title: string; exportedOn: string; groups: NoteGroup[] }): string {
  const out = [`# ${escapeMarkdown(input.title)}: notes`, "", `Exported on ${input.exportedOn}.`];
  for (const group of input.groups) {
    out.push("", `## ${escapeMarkdown(group.name)}`);
    for (const note of group.notes) {
      out.push(
        "",
        `### ${escapeMarkdown(note.title)}`,
        "",
        `[Watch on YouTube](${youtubeWatchUrl(note.youtubeId)})`,
        "",
        noteToMarkdown(note.doc, note.youtubeId),
      );
    }
  }
  if (input.groups.length === 0) out.push("", "No notes in this plan yet.");
  return `${out.join("\n")}\n`;
}

/**
 * The export's file name, from the plan title: only letters, digits, spaces, dots,
 * underscores and hyphens (accents are dropped, other characters removed), at most 80
 * characters, never starting or ending with a dot or space. "notes.md" if nothing is left.
 */
export function exportFileName(title: string): string {
  const name = title
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9 ._-]/g, "")
    .replace(/\s+/g, " ")
    .slice(0, 80)
    .replace(/^[ .]+|[ .]+$/g, "");
  return name ? `${name} notes.md` : "notes.md";
}
