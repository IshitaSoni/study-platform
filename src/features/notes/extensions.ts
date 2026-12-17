import StarterKit from "@tiptap/starter-kit";
import { TimestampNode } from "./timestamp-node";

/**
 * The editor's extensions: the basic formatting allowed in notes (see noteDocSchema) and
 * timestamps. Shared by the editor and its test, so the test checks what students produce.
 */
export function noteExtensions() {
  return [
    StarterKit.configure({
      heading: { levels: [2, 3] },
      // Pasted code keeps no language (`language-js` classes are ignored), as the schema allows none.
      codeBlock: { languageClassPrefix: null },
      blockquote: false,
      horizontalRule: false,
      strike: false,
      underline: false,
      link: false,
    }),
    TimestampNode,
  ];
}
