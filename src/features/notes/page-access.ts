import { planAccess } from "@/features/plans/access";
import type { PlanStatus } from "@/features/plans/status";

/**
 * What the notes page offers for a plan in each status. Pure. Notes are readable and
 * exportable in every status and edited only in the hub on an active plan; videos and
 * timestamps link into the hub only when the hub is open (active plans).
 */
export interface NotesPageAccess {
  hubLinks: boolean;
  explanation: string;
}

export const ACTIVE_NOTES_TEXT = "Your notes, read-only. To edit a note, open its video in the learning hub.";
export const PAUSED_NOTES_TEXT = "This plan is paused, so your notes are read-only. Resume this plan to open videos.";
export const FINISHED_NOTES_TEXT = "This plan is finished, so your notes are read-only and its videos can no longer be opened here.";

export function notesPageAccess(status: PlanStatus): NotesPageAccess {
  const { hub } = planAccess(status);
  if (hub) return { hubLinks: true, explanation: ACTIVE_NOTES_TEXT };
  return { hubLinks: false, explanation: status === "paused" ? PAUSED_NOTES_TEXT : FINISHED_NOTES_TEXT };
}
