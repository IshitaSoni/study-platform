import Link from "next/link";
import { NotebookText } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { ExportNotesLink } from "./export-link";

/** The plan page's Notes section: the notes page and the Markdown download (any status). */
export function NotesSection({ planId, count, editable }: { planId: string; count: number; editable: boolean }) {
  return (
    <section aria-labelledby="notes-heading" className="grid gap-2">
      <h2 id="notes-heading" className="text-lg font-semibold">
        Notes
      </h2>
      <p>
        {count === 0 ? "No notes yet." : count === 1 ? "1 video has a note." : `${count} videos have notes.`}{" "}
        {editable ? "You write notes beside each video in the learning hub." : "Notes stay readable and downloadable."}
      </p>
      <div className="flex flex-wrap gap-2">
        <Link href={`/plans/${encodeURIComponent(planId)}/notes`} className={buttonVariants({ variant: "outline" })}>
          <NotebookText aria-hidden="true" />
          View all notes
        </Link>
        <ExportNotesLink planId={planId} />
      </div>
    </section>
  );
}
