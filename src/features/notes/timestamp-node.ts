import { Node, mergeAttributes } from "@tiptap/react";
import { MAX_TIMESTAMP_SECONDS, formatNoteTimestamp } from "./content";

/**
 * A video timestamp inside a note: an inline link showing mm:ss. Clicking it in the hub
 * seeks the player (handled by the editor, see notes-editor.tsx). Stored as
 * { type: "timestamp", attrs: { seconds } }.
 */
export const TimestampNode = Node.create({
  name: "timestamp",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      seconds: {
        default: 0,
        parseHTML: (element) => {
          const value = Number(element.getAttribute("data-timestamp"));
          return Number.isInteger(value) && value >= 0 && value <= MAX_TIMESTAMP_SECONDS ? value : 0;
        },
        renderHTML: (attributes) => ({ "data-timestamp": String(attributes.seconds) }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "a[data-timestamp]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const label = formatNoteTimestamp(node.attrs.seconds as number);
    return [
      "a",
      mergeAttributes(HTMLAttributes, {
        href: `#t=${label}`,
        class: "note-timestamp",
        "aria-label": `Jump to ${label} in the video`,
      }),
      label,
    ];
  },

  renderText({ node }) {
    return `[${formatNoteTimestamp(node.attrs.seconds as number)}]`;
  },
});
