import type { ReactNode } from "react";
import { formatNoteTimestamp, type NoteBlock, type NoteDoc, type NoteInline, type NoteListItem } from "./content";

/**
 * A note, read-only, rendered from its validated JSON (never as raw HTML). Timestamps link
 * to that moment of the video on YouTube, since paused and finished plans have no player.
 */
export function NoteView({ doc, youtubeId }: { doc: NoteDoc; youtubeId: string }) {
  return <div className="note-content">{doc.content.map((block, i) => renderBlock(block, i, youtubeId))}</div>;
}

const watchAt = (youtubeId: string, seconds: number) =>
  `https://www.youtube.com/watch?v=${encodeURIComponent(youtubeId)}&t=${seconds}s`;

function renderInline(node: NoteInline, key: number, youtubeId: string): ReactNode {
  if (node.type === "hardBreak") return <br key={key} />;
  if (node.type === "timestamp") {
    const label = formatNoteTimestamp(node.attrs.seconds);
    return (
      <a
        key={key}
        href={watchAt(youtubeId, node.attrs.seconds)}
        target="_blank"
        rel="noopener noreferrer"
        className="note-timestamp"
      >
        {label}
        <span className="sr-only"> (opens the video at this moment on YouTube in a new tab)</span>
      </a>
    );
  }
  let out: ReactNode = node.text;
  for (const mark of node.marks ?? []) {
    if (mark.type === "bold") out = <strong>{out}</strong>;
    else if (mark.type === "italic") out = <em>{out}</em>;
    else out = <code>{out}</code>;
  }
  return <span key={key}>{out}</span>;
}

const inlines = (content: NoteInline[] | undefined, youtubeId: string) =>
  (content ?? []).map((node, i) => renderInline(node, i, youtubeId));

const items = (content: NoteListItem[], youtubeId: string) =>
  content.map((item, i) => <li key={i}>{item.content.map((block, j) => renderBlock(block, j, youtubeId))}</li>);

function renderBlock(block: NoteBlock, key: number, youtubeId: string): ReactNode {
  switch (block.type) {
    case "paragraph":
      return <p key={key}>{inlines(block.content, youtubeId)}</p>;
    case "heading":
      // Inside the plan page, note headings sit under the video's heading (h3).
      return block.attrs.level === 2 ? (
        <h4 key={key}>{inlines(block.content, youtubeId)}</h4>
      ) : (
        <h5 key={key}>{inlines(block.content, youtubeId)}</h5>
      );
    case "codeBlock":
      return (
        <pre key={key}>
          <code>{(block.content ?? []).map((t) => t.text).join("")}</code>
        </pre>
      );
    case "bulletList":
      return <ul key={key}>{items(block.content, youtubeId)}</ul>;
    case "orderedList":
      return (
        <ol key={key} start={block.attrs?.start}>
          {items(block.content, youtubeId)}
        </ol>
      );
  }
}
