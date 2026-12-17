import type { PlanDetail } from "@/server/db/plans";
import { isEmptyNote, type NoteDoc } from "./content";
import { ExportNotesLink } from "./export-link";
import { NoteView } from "./note-view";

export interface ReadableNote {
  videoId: string;
  doc: NoteDoc;
}

export const PAUSED_NOTES_TEXT = "This plan is paused, so your notes are read-only. Resume it to edit them in the learning hub.";
export const FINISHED_NOTES_TEXT = "This plan is finished, so your notes are read-only. They stay available here.";

/**
 * A paused or finished plan's notes, read-only, in course order with each video's title.
 * Writing happens only in the hub, on active plans.
 */
export function ReadOnlyNotes({
  planId,
  sections,
  notes,
  explanation,
}: {
  planId: string;
  sections: PlanDetail["sections"];
  notes: ReadableNote[];
  explanation: string;
}) {
  const byVideo = new Map(notes.filter((n) => !isEmptyNote(n.doc)).map((n) => [n.videoId, n.doc]));
  const seen = new Set<string>();
  const videos = sections.flatMap((s) => s.videos).filter((v) => byVideo.has(v.id) && !seen.has(v.id) && seen.add(v.id));

  return (
    <section aria-labelledby="notes-heading" className="grid gap-3">
      <h2 id="notes-heading" className="text-lg font-semibold">
        Notes
      </h2>
      <p>{explanation}</p>
      <ExportNotesLink planId={planId} />
      {videos.length === 0 ? (
        <p className="text-muted-foreground">You did not write any notes in this plan.</p>
      ) : (
        <ol className="grid gap-3">
          {videos.map((video) => (
            <li key={video.id} className="grid gap-2 rounded-xl border bg-card p-4">
              <h3 className="font-semibold break-words">{video.title}</h3>
              <NoteView doc={byVideo.get(video.id)!} youtubeId={video.youtube_video_id} />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
