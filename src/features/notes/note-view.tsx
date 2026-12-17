import Link from "next/link";
import type { ReactNode } from "react";
import { formatNoteTimestamp, type NoteBlock, type NoteDoc, type NoteInline, type NoteListItem } from "./content";

/**
 * A note, read-only, rendered from its validated JSON (never as raw HTML). With
 * `timestampHref`, timestamps link there (into the hub, on active plans); without it they
 * are plain text.
 */
export function NoteView({ doc, timestampHref }: { doc: NoteDoc; timestampHref?: TimestampHref }) {
  return <div className="note-content">{doc.content.map((block, i) => renderBlock(block, i, timestampHref))}</div>;
}

export type TimestampHref = (seconds: number) => string;

function renderInline(node: NoteInline, key: number, href: TimestampHref | undefined): ReactNode {
  if (node.type === "hardBreak") return <br key={key} />;
  if (node.type === "timestamp") {
    const label = formatNoteTimestamp(node.attrs.seconds);
    return href ? (
      <Link key={key} href={href(node.attrs.seconds)} className="note-timestamp">
        {label}
        <span className="sr-only"> (play the video from here)</span>
      </Link>
    ) : (
      <span key={key} className="font-mono text-sm">
        {label}
      </span>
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

const inlines = (content: NoteInline[] | undefined, href?: TimestampHref) =>
  (content ?? []).map((node, i) => renderInline(node, i, href));

const items = (content: NoteListItem[], href?: TimestampHref) =>
  content.map((item, i) => <li key={i}>{item.content.map((block, j) => renderBlock(block, j, href))}</li>);

function renderBlock(block: NoteBlock, key: number, href?: TimestampHref): ReactNode {
  switch (block.type) {
    case "paragraph":
      return <p key={key}>{inlines(block.content, href)}</p>;
    case "heading":
      // Inside the plan page, note headings sit under the video's heading (h3).
      return block.attrs.level === 2 ? (
        <h4 key={key}>{inlines(block.content, href)}</h4>
      ) : (
        <h5 key={key}>{inlines(block.content, href)}</h5>
      );
    case "codeBlock":
      return (
        <pre key={key}>
          <code>{(block.content ?? []).map((t) => t.text).join("")}</code>
        </pre>
      );
    case "bulletList":
      return <ul key={key}>{items(block.content, href)}</ul>;
    case "orderedList":
      return (
        <ol key={key} start={block.attrs?.start}>
          {items(block.content, href)}
        </ol>
      );
  }
}
