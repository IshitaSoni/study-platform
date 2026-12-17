"use server";

import { z } from "zod";
import { getVerifiedUser } from "@/server/db/auth";
import { NoteRefusedError, noteWriteContext, upsertNote } from "@/server/db/notes";
import { SIGNED_OUT_MESSAGE } from "../plans/messages";
import { NOTE_TOO_LARGE_MESSAGE, parseNoteJson } from "./content";

// Nothing in this file may log emails, tokens or note content.

const idsSchema = z.object({ planId: z.uuid(), videoId: z.uuid() });

/**
 * retry: the browser keeps the text and tries again (a network or server problem).
 * Without retry the same content would be refused again, so the student has to change
 * something first (too long) or cannot write here (plan not active).
 */
export type SaveNoteResult =
  | { status: "saved"; savedAt: string }
  | { status: "error"; reason: "too_large" | "not_active" | "invalid" | "signed_out" | "failed"; message: string; retry: boolean };

const NOT_ACTIVE =
  "This plan is not active any more, so notes cannot be saved. Your text is still here; copy it if you need it.";
const FAILED = "Could not save your note. Your text is safe here; we will try again.";

/** Saves the note for one video of an active plan. Checked here and again by the database. */
export async function saveNote(raw: unknown): Promise<SaveNoteResult> {
  try {
    const user = await getVerifiedUser();
    if (!user) return { status: "error", reason: "signed_out", message: SIGNED_OUT_MESSAGE, retry: false };

    const ids = idsSchema.safeParse(raw);
    // The note arrives as a JSON string (see parseNoteJson).
    const content = (raw as { content?: unknown } | null)?.content;
    if (!ids.success) return { status: "error", reason: "invalid", message: FAILED, retry: false };
    const note = parseNoteJson(content);
    if (!note.ok) {
      // Node, mark and attribute names only (issueLocation); never note text.
      if (note.reason === "invalid") console.warn("[notes] note refused:", note.where ?? "unknown");
      return note.reason === "too_large"
        ? { status: "error", reason: "too_large", message: NOTE_TOO_LARGE_MESSAGE, retry: false }
        : { status: "error", reason: "invalid", message: "This note contains formatting we cannot save.", retry: false };
    }

    const { planId, videoId } = ids.data;
    const context = await noteWriteContext(user.id, planId, videoId);
    if (context.status !== "active") return { status: "error", reason: "not_active", message: NOT_ACTIVE, retry: false };
    if (!context.videoInPlan) {
      return { status: "error", reason: "invalid", message: "This video is not part of the plan.", retry: false };
    }

    const savedAt = await upsertNote(user.id, planId, videoId, note.doc, note.timestamps);
    return { status: "saved", savedAt };
  } catch (error) {
    if (error instanceof NoteRefusedError) {
      if (error.reason === "not_active") return { status: "error", reason: "not_active", message: NOT_ACTIVE, retry: false };
      if (error.reason === "too_large") {
        return { status: "error", reason: "too_large", message: NOTE_TOO_LARGE_MESSAGE, retry: false };
      }
      if (error.reason === "not_in_plan") {
        return { status: "error", reason: "invalid", message: "This video is not part of the plan.", retry: false };
      }
    }
    return { status: "error", reason: "failed", message: FAILED, retry: true };
  }
}
