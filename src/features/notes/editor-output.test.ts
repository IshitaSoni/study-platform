// @vitest-environment happy-dom
import { Editor } from "@tiptap/react";
import { afterEach, describe, expect, it } from "vitest";
import { EMPTY_NOTE, parseNote, parseNoteJson, type ParsedNote } from "./content";
import { noteExtensions } from "./extensions";
import { TOOLBAR_COMMANDS, insertTimestamp } from "./toolbar-commands";

/**
 * The real editor, with the hub's extensions and the toolbar's own commands, produces
 * notes the server accepts, sent the way the browser sends them (a JSON string).
 */
let editors: Editor[] = [];
afterEach(() => {
  editors.forEach((e) => e.destroy());
  editors = [];
});

function make(text = "Some text") {
  const editor = new Editor({ extensions: noteExtensions(), content: EMPTY_NOTE });
  editors.push(editor);
  editor.commands.insertContent(text);
  // Select the text itself (inside its paragraph), as a student would before pressing a button.
  editor.commands.setTextSelection({ from: 1, to: editor.state.doc.content.size - 1 });
  return editor;
}

/** What the browser sends: the editor's JSON as a string. */
const send = (editor: Editor): ParsedNote => parseNoteJson(JSON.stringify(editor.getJSON()));

/** The node or mark each button should produce. */
const PRODUCES: Record<string, string> = {
  bold: '"type":"bold"',
  italic: '"type":"italic"',
  h2: '"type":"heading","attrs":{"level":2}',
  h3: '"type":"heading","attrs":{"level":3}',
  bulletList: '"type":"bulletList"',
  orderedList: '"type":"orderedList"',
  code: '"type":"code"',
  codeBlock: '"type":"codeBlock"',
};

describe("each toolbar button's output is accepted", () => {
  it("covers every button", () => {
    expect(TOOLBAR_COMMANDS.map((c) => c.id).sort()).toEqual(Object.keys(PRODUCES).sort());
  });

  it.each(TOOLBAR_COMMANDS.map((c) => [c.label, c] as const))("%s", (_, command) => {
    const editor = make();
    command.run(editor);
    expect(command.isActive(editor)).toBe(true);
    expect(JSON.stringify(editor.getJSON())).toContain(PRODUCES[command.id]);
    expect(send(editor)).toMatchObject({ ok: true });
  });

  it("Add timestamp", () => {
    const editor = make();
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    insertTimestamp(editor, 195.7);
    const result = send(editor);
    expect(result).toMatchObject({ ok: true, timestamps: [195] });
  });

  it("every button's output and a timestamp together in one note, with a nested list", () => {
    // Each button's real output, from its own editor, joined into one document.
    const blocks = TOOLBAR_COMMANDS.flatMap((command) => {
      const editor = make(`text for ${command.id}`);
      command.run(editor);
      return editor.getJSON().content ?? [];
    });
    const stamped = make("see ");
    stamped.commands.setTextSelection(stamped.state.doc.content.size - 1);
    insertTimestamp(stamped, 61);
    const nested = make("outer");
    nested.chain().toggleBulletList().focus("end").splitListItem("listItem").sinkListItem("listItem").insertContent("inner").run();

    const editor = new Editor({
      extensions: noteExtensions(),
      content: { type: "doc", content: [...blocks, ...(stamped.getJSON().content ?? []), ...(nested.getJSON().content ?? [])] },
    });
    editors.push(editor);
    const json = JSON.stringify(editor.getJSON());
    for (const produced of Object.values(PRODUCES)) expect(json).toContain(produced);
    expect(json).toContain('"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"outer"}]},{"type":"bulletList"');
    expect(send(editor)).toMatchObject({ ok: true, timestamps: [61] });
  });

  it("a saved note loads back unchanged", () => {
    const editor = make("hello");
    insertTimestamp(editor, 61);
    TOOLBAR_COMMANDS.find((c) => c.id === "h2")!.run(editor);
    const saved = send(editor);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    const again = new Editor({ extensions: noteExtensions(), content: saved.doc });
    editors.push(again);
    expect(send(again)).toEqual(saved);
    expect(again.getText()).toContain("[01:01]");
  });
});

describe("why the note is sent as a string", () => {
  it("the editor's attribute objects have no prototype (server actions cannot pass them)", () => {
    const editor = make();
    TOOLBAR_COMMANDS.find((c) => c.id === "h2")!.run(editor);
    const heading = editor.getJSON().content![0] as { attrs: object };
    expect(Object.getPrototypeOf(heading.attrs)).toBeNull();
    // As a string, the same note is accepted.
    expect(send(editor).ok).toBe(true);
  });
});

describe("pasted content", () => {
  it("formatting the notes do not allow is dropped by the editor, so the note still saves", () => {
    const editor = make();
    editor.commands.setContent(
      '<h1>One</h1><blockquote><p>quote</p></blockquote><p><s>strike</s> <a href="javascript:alert(1)">link</a></p><img src="x"><pre><code class="language-js">x</code></pre>',
    );
    const json = JSON.stringify(editor.getJSON());
    expect(json).not.toMatch(/javascript:|"link"|"image"|"blockquote"|"language":"js"/);
    expect(send(editor).ok).toBe(true);
  });

  it("an object built by hand with a link or image is refused", () => {
    expect(parseNote({ type: "doc", content: [{ type: "image", attrs: { src: "x" } }] }).ok).toBe(false);
  });
});
