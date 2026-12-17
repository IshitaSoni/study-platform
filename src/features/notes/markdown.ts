import { formatNoteTimestamp, isEmptyNote, type NoteBlock, type NoteDoc, type NoteInline } from "./content";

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

export interface ExportSection {
  name: string;
  videos: { title: string; youtubeId: string; note: NoteDoc | null }[];
}

/** All of a plan's notes, in course order. Videos without notes are left out. */
export function planNotesMarkdown(input: { subject: string; exportedOn: string; sections: ExportSection[] }): string {
  const out = [`# ${escapeMarkdown(input.subject)}: notes`, "", `Exported on ${input.exportedOn}.`];
  let any = false;
  for (const section of input.sections) {
    const withNotes = section.videos.filter((v) => v.note && !isEmptyNote(v.note));
    if (withNotes.length === 0) continue;
    any = true;
    out.push("", `## ${escapeMarkdown(section.name)}`);
    for (const video of withNotes) {
      out.push(
        "",
        `### ${escapeMarkdown(video.title)}`,
        "",
        `[Watch on YouTube](${watchAt(video.youtubeId, 0).replace(/&t=0s$/, "")})`,
        "",
        noteToMarkdown(video.note!, video.youtubeId),
      );
    }
  }
  if (!any) out.push("", "No notes in this plan yet.");
  return `${out.join("\n")}\n`;
}

/** A safe file name for the export: letters, digits and dashes only. */
export function exportFileName(subject: string): string {
  const slug = subject
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "-")
    .slice(0, 60)
    .replace(/^-+|-+$/g, "");
  return slug ? `notes-${slug}.md` : "notes.md";
}
