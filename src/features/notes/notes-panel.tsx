"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import type { NoteDoc } from "./content";
import { NotesEditor } from "./notes-editor";

/**
 * The notes area below the video. It can be collapsed to give the video the room; the
 * editor stays mounted while hidden, so unsaved text and autosave carry on.
 */
export function NotesPanel(props: { planId: string; videoId: string; initialContent: NoteDoc | null }) {
  const [open, setOpen] = useState(true);
  const bodyId = useId();
  return (
    <section aria-labelledby="notes-heading" className="grid gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="notes-heading" className="text-lg font-semibold">
          Notes
        </h2>
        <Button type="button" variant="outline" size="sm" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)}>
          {open ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
          {open ? "Hide notes" : "Show notes"}
        </Button>
      </div>
      <div id={bodyId} hidden={!open}>
        <NotesEditor {...props} />
      </div>
    </section>
  );
}
