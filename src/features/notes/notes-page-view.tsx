import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { watchAtHref, watchHref } from "@/features/hub/playback";
import { formatLongDate } from "@/features/plans/format";
import type { PlanStatus } from "@/features/plans/status";
import { toLocalDate } from "@/lib/dates";
import { formatNoteTimestamp } from "./content";
import { ExportNotesLink } from "./export-link";
import { noteCount, type NoteEntry, type NoteGroup } from "./grouping";
import { NoteView, type TimestampHref } from "./note-view";
import { notesPageAccess } from "./page-access";

const linkClass = "rounded underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

export const ACCOUNT_EXPORT_TEXT =
  "To export all your data, including every plan, contact us. Full account export is planned.";

/**
 * Every note in a plan, read-only, grouped by section and video in plan order. Notes are
 * edited only in the hub, on an active plan. Videos and timestamps link into the hub only
 * when the plan is active.
 */
export function NotesPageView({
  plan,
  groups,
  timeZone,
}: {
  plan: { id: string; subject: string; status: string };
  groups: NoteGroup[];
  timeZone: string;
}) {
  const access = notesPageAccess(plan.status as PlanStatus);
  const count = noteCount(groups);

  return (
    <div className="grid gap-8">
      <div className="grid gap-3">
        <Link href={`/plans/${plan.id}`} className={`${linkClass} inline-flex items-center gap-1 justify-self-start text-sm`}>
          <ChevronLeft aria-hidden="true" className="size-4" />
          Back to plan
        </Link>
        <h1 className="text-2xl font-bold tracking-tight break-words">Notes: {plan.subject}</h1>
        <p>{access.explanation}</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <ExportNotesLink planId={plan.id} />
          <p className="text-sm text-muted-foreground">
            {count === 0 ? "No notes yet" : count === 1 ? "1 note" : `${count} notes`}
          </p>
        </div>
        <p className="text-sm text-muted-foreground">{ACCOUNT_EXPORT_TEXT}</p>
      </div>

      {groups.length === 0 ? (
        <section aria-labelledby="no-notes-heading" className="grid gap-2 rounded-xl border border-dashed p-6">
          <h2 id="no-notes-heading" className="font-semibold">
            No notes in this plan yet
          </h2>
          <p className="text-muted-foreground">
            {access.hubLinks
              ? "Open a video in the learning hub and write in the notes area below it."
              : "This plan has no notes."}
          </p>
        </section>
      ) : (
        groups.map((group) => (
          <section key={group.sectionId} aria-labelledby={`section-${group.sectionId}`} className="grid gap-3">
            <h2 id={`section-${group.sectionId}`} className="text-lg font-semibold break-words">
              {group.name}
            </h2>
            <ol className="grid gap-3">
              {group.notes.map((note) => (
                <NoteCard key={note.videoId} planId={plan.id} note={note} hubLinks={access.hubLinks} timeZone={timeZone} />
              ))}
            </ol>
          </section>
        ))
      )}
    </div>
  );
}

function NoteCard({
  planId,
  note,
  hubLinks,
  timeZone,
}: {
  planId: string;
  note: NoteEntry;
  hubLinks: boolean;
  timeZone: string;
}) {
  const timestampHref: TimestampHref | undefined = hubLinks
    ? (seconds) => watchAtHref(planId, note.videoId, seconds)
    : undefined;
  const edited = formatLongDate(toLocalDate(note.updatedAt, timeZone));

  return (
    <li className="grid min-w-0 gap-3 rounded-xl border bg-card p-4">
      <div className="grid gap-1">
        <h3 className="font-semibold break-words">
          {hubLinks ? (
            <Link href={watchHref(planId, note.videoId)} className={linkClass}>
              {note.title}
            </Link>
          ) : (
            note.title
          )}
        </h3>
        <p className="text-sm text-muted-foreground">
          Last edited <time dateTime={note.updatedAt}>{edited}</time>
        </p>
      </div>

      <div className="min-w-0 overflow-x-auto break-words">
        <NoteView doc={note.doc} timestampHref={timestampHref} />
      </div>

      {note.timestamps.length > 0 && (
        <div className="grid gap-1 border-t pt-3">
          <h4 className="text-sm font-medium">Timestamps</h4>
          <ul className="flex flex-wrap gap-2" aria-label={`Timestamps in your note on ${note.title}`}>
            {note.timestamps.map((seconds) => (
              <li key={seconds}>
                {timestampHref ? (
                  <Link
                    href={timestampHref(seconds)}
                    className="inline-flex min-h-9 items-center rounded-md border px-2 font-mono text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {formatNoteTimestamp(seconds)}
                    <span className="sr-only"> (play the video from here)</span>
                  </Link>
                ) : (
                  <span className="inline-flex min-h-9 items-center rounded-md border px-2 font-mono text-sm">
                    {formatNoteTimestamp(seconds)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}
