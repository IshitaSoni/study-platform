"use client";

import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { Clock } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useHub } from "@/features/hub/hub-context";
import { cn } from "@/lib/utils";
import { AUTOSAVE_DELAY_MS, hasUnsavedText, retryDelay, saveStatusText, type SaveState } from "./autosave";
import {
  EMPTY_NOTE,
  MAX_NOTE_BYTES,
  NOTE_TOO_LARGE_MESSAGE,
  formatNoteTimestamp,
  noteBytes,
  noteTimestamps,
  type NoteDoc,
} from "./content";
import { saveNote } from "./note-actions";
import { noteExtensions } from "./extensions";
import { TOOLBAR_COMMANDS, insertTimestamp, type ToolbarCommand } from "./toolbar-commands";

/**
 * The notes for one video, below the player. Autosaves about 1.5 s after the last change.
 * A failed save never loses text: it stays in the editor, and the save is retried (with
 * growing waits) until it works. Only one save runs at a time; changes made meanwhile are
 * saved right after it. Keyed by video on the page.
 */
export function NotesEditor({
  planId,
  videoId,
  initialContent,
}: {
  planId: string;
  videoId: string;
  initialContent: NoteDoc | null;
}) {
  const { controls } = useHub();
  const [state, setState] = useState<SaveState>({ kind: "idle" });
  const [timestamps, setTimestamps] = useState<number[]>(() => (initialContent ? noteTimestamps(initialContent) : []));
  const [hint, setHint] = useState("");

  const saved = useRef(JSON.stringify(initialContent ?? EMPTY_NOTE));
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inFlight = useRef(false);
  const attempt = useRef(0);
  const blocked = useRef(false);
  const editorRef = useRef<Editor | null>(null);
  const flushRef = useRef<() => Promise<void>>(async () => {});

  const schedule = useCallback((ms: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flushRef.current(), ms);
  }, []);

  const flush = useCallback(async () => {
    const editor = editorRef.current;
    if (!editor || blocked.current) return;
    if (inFlight.current) return; // the running save schedules the next one
    const content = editor.getJSON();
    const json = JSON.stringify(content);
    if (json === saved.current) {
      setState({ kind: "saved" });
      return;
    }
    if (noteBytes(content) > MAX_NOTE_BYTES) {
      // Not sent: the server would refuse it too. Saving resumes after the next change.
      setState({ kind: "blocked", message: NOTE_TOO_LARGE_MESSAGE });
      return;
    }

    inFlight.current = true;
    setState({ kind: "saving" });
    let result: Awaited<ReturnType<typeof saveNote>>;
    try {
      // Sent as a string: the editor's attribute objects have no prototype, and server
      // actions replace such objects instead of sending them (see parseNoteJson).
      result = await saveNote({ planId, videoId, content: json });
    } catch {
      result = {
        status: "error",
        reason: "failed",
        message: "Could not reach the server. Your text is safe here; we will try again.",
        retry: true,
      };
    }
    inFlight.current = false;

    if (result.status === "saved") {
      saved.current = json;
      attempt.current = 0;
      const latest = JSON.stringify(editorRef.current?.getJSON());
      if (latest !== json) {
        setState({ kind: "unsaved" });
        schedule(AUTOSAVE_DELAY_MS);
      } else {
        setState({ kind: "saved" });
      }
    } else if (result.retry) {
      attempt.current += 1;
      setState({ kind: "retrying", message: result.message });
      schedule(retryDelay(attempt.current));
    } else {
      setState({ kind: "blocked", message: result.message });
      if (result.reason === "not_active" || result.reason === "signed_out") {
        // Nothing can be saved from here; keep the text on screen, read-only.
        blocked.current = true;
        editor.setEditable(false);
      }
    }
  }, [planId, videoId, schedule]);

  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    extensions: noteExtensions(),
    content: initialContent ?? EMPTY_NOTE,
    editorProps: {
      attributes: {
        class: "note-content min-h-48 rounded-b-xl px-4 py-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        "aria-label": "Notes for this video",
        "aria-multiline": "true",
        role: "textbox",
      },
      handleClickOn: (_view, _pos, node, _nodePos, event) => {
        if (node.type.name !== "timestamp") return false;
        event.preventDefault();
        controls()?.seek(node.attrs.seconds as number);
        return true;
      },
    },
    onUpdate: ({ editor: current }) => {
      setTimestamps(noteTimestamps(current.getJSON() as NoteDoc));
      setHint("");
      if (blocked.current) return;
      setState({ kind: "unsaved" });
      schedule(AUTOSAVE_DELAY_MS);
    },
  });

  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  // Warn before leaving with unsaved text; save at once when moving to another video.
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (hasUnsavedText(stateRef.current)) event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      clearTimeout(timer.current);
      if (hasUnsavedText(stateRef.current)) void flushRef.current();
    };
  }, []);

  const addTimestamp = () => {
    const time = controls()?.currentTime();
    if (!editor || time === null || time === undefined) {
      setHint("The video is not ready yet. Start it, then add a timestamp.");
      return;
    }
    insertTimestamp(editor, time);
  };

  const error = state.kind === "retrying" || state.kind === "blocked";
  return (
    <div className="grid gap-2">
      <div className="rounded-xl border bg-card">
        <Toolbar editor={editor} onTimestamp={addTimestamp} />
        <EditorContent editor={editor} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        {/* Routine states are not announced (they change on every pause in typing); errors are. */}
        <p className={cn(error && "sr-only")}>{error ? "" : saveStatusText(state)}</p>
        <div role="alert" className="contents">
          {error && (
            <p className="flex flex-wrap items-center gap-2 rounded-lg border-2 border-destructive px-3 py-2">
              {saveStatusText(state)}
              {state.kind === "retrying" && (
                <Button type="button" size="sm" variant="outline" onClick={() => void flush()}>
                  Try again now
                </Button>
              )}
            </p>
          )}
        </div>
        {hint && <p role="status">{hint}</p>}
      </div>

      {timestamps.length > 0 && (
        <div className="grid gap-1">
          <h3 className="text-sm font-medium">Timestamps in this note</h3>
          <ul className="flex flex-wrap gap-2">
            {timestamps.map((seconds) => (
              <li key={seconds}>
                <Button type="button" size="sm" variant="outline" onClick={() => controls()?.seek(seconds)}>
                  <Clock aria-hidden="true" />
                  <span className="sr-only">Jump to </span>
                  {formatNoteTimestamp(seconds)}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Visible text of each button; the accessible name is the command's label. */
const BUTTON_TEXT: Record<ToolbarCommand["id"], ReactNode> = {
  bold: <span className="font-bold">B</span>,
  italic: <span className="italic">I</span>,
  h2: "H2",
  h3: "H3",
  bulletList: "• List",
  orderedList: "1. List",
  code: <code>{"<>"}</code>,
  codeBlock: <code>{"{ }"}</code>,
};

function Toolbar({ editor, onTimestamp }: { editor: Editor | null; onTimestamp: () => void }) {
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            pressed: Object.fromEntries(TOOLBAR_COMMANDS.map((c) => [c.id, c.isActive(e)])) as Record<string, boolean>,
            editable: e.isEditable,
          }
        : null,
  });
  const disabled = !editor || !active?.editable;

  return (
    <div role="toolbar" aria-label="Formatting" className="flex flex-wrap items-center gap-1 border-b p-2">
      {TOOLBAR_COMMANDS.map((command) => (
        <ToolButton
          key={command.id}
          label={command.label}
          shortcut={command.shortcut}
          pressed={active?.pressed[command.id]}
          disabled={disabled}
          onClick={() => editor && command.run(editor)}
        >
          {BUTTON_TEXT[command.id]}
        </ToolButton>
      ))}
      <span className="mx-1 h-6 w-px bg-border" aria-hidden="true" />
      <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={onTimestamp}>
        <Clock aria-hidden="true" />
        Add timestamp
      </Button>
    </div>
  );
}

function ToolButton({
  label,
  shortcut,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string;
  shortcut?: string;
  pressed: boolean | undefined;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant={pressed ? "default" : "ghost"}
      aria-pressed={pressed ?? false}
      aria-label={label}
      title={shortcut ? `${label} (${shortcut})` : label}
      disabled={disabled}
      onClick={onClick}
      className="min-w-9"
    >
      {children}
    </Button>
  );
}
