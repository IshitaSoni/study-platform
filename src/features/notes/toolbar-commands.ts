import type { Editor } from "@tiptap/react";

/**
 * What each toolbar button does and when it shows as pressed. Shared by the toolbar and
 * its test, so the test checks exactly what the buttons produce.
 */
export interface ToolbarCommand {
  id: "bold" | "italic" | "h2" | "h3" | "bulletList" | "orderedList" | "code" | "codeBlock";
  label: string;
  shortcut?: string;
  run(editor: Editor): void;
  isActive(editor: Editor): boolean;
}

export const TOOLBAR_COMMANDS: ToolbarCommand[] = [
  {
    id: "bold",
    label: "Bold",
    shortcut: "Ctrl+B",
    run: (e) => e.chain().focus().toggleBold().run(),
    isActive: (e) => e.isActive("bold"),
  },
  {
    id: "italic",
    label: "Italic",
    shortcut: "Ctrl+I",
    run: (e) => e.chain().focus().toggleItalic().run(),
    isActive: (e) => e.isActive("italic"),
  },
  {
    id: "h2",
    label: "Heading",
    run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(),
    isActive: (e) => e.isActive("heading", { level: 2 }),
  },
  {
    id: "h3",
    label: "Subheading",
    run: (e) => e.chain().focus().toggleHeading({ level: 3 }).run(),
    isActive: (e) => e.isActive("heading", { level: 3 }),
  },
  {
    id: "bulletList",
    label: "Bullet list",
    run: (e) => e.chain().focus().toggleBulletList().run(),
    isActive: (e) => e.isActive("bulletList"),
  },
  {
    id: "orderedList",
    label: "Numbered list",
    run: (e) => e.chain().focus().toggleOrderedList().run(),
    isActive: (e) => e.isActive("orderedList"),
  },
  {
    id: "code",
    label: "Code",
    run: (e) => e.chain().focus().toggleCode().run(),
    isActive: (e) => e.isActive("code"),
  },
  {
    id: "codeBlock",
    label: "Code block",
    run: (e) => e.chain().focus().toggleCodeBlock().run(),
    isActive: (e) => e.isActive("codeBlock"),
  },
];

/** "Add timestamp": the time as a timestamp link, then a space to keep typing after it. */
export function insertTimestamp(editor: Editor, seconds: number) {
  editor
    .chain()
    .focus()
    .insertContent([{ type: "timestamp", attrs: { seconds: Math.floor(seconds) } }, { type: "text", text: " " }])
    .run();
}
