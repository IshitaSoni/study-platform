import type { Json } from "./types";
import { createClient } from "./supabase-server";

/**
 * Notes, read and written with the student's own session (RLS applies). Note content is
 * never logged: errors are reported by Postgres error code only.
 */

/** The database refused a note write. */
export class NoteRefusedError extends Error {
  constructor(readonly reason: "not_active" | "not_in_plan" | "too_large" | "failed") {
    super(`Note write refused: ${reason}`);
    this.name = "NoteRefusedError";
  }
}

function refused(code: string | undefined): NoteRefusedError {
  if (code === "PL005") return new NoteRefusedError("not_active");
  if (code === "PL006") return new NoteRefusedError("not_in_plan");
  if (code === "23514") return new NoteRefusedError("too_large");
  console.error("[db] note write failed", code ?? "unknown");
  return new NoteRefusedError("failed");
}

/** One note's stored content, or null if the student has none for this video. */
export async function getNote(userId: string, planId: string, videoId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notes")
    .select("content, updated_at")
    .eq("user_id", userId)
    .eq("plan_id", planId)
    .eq("video_id", videoId)
    .maybeSingle();
  if (error) throw new Error("Could not load your notes.");
  return data;
}

/** Every note in a plan, for reading on the plan page. */
export async function listNotes(userId: string, planId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notes")
    .select("video_id, content, updated_at")
    .eq("user_id", userId)
    .eq("plan_id", planId);
  if (error) throw new Error("Could not load your notes.");
  return data;
}

/** The plan's status and whether the video is one of its videos, for the server-side check. */
export async function noteWriteContext(userId: string, planId: string, videoId: string) {
  const supabase = await createClient();
  const [plan, video] = await Promise.all([
    supabase.from("plans").select("status").eq("id", planId).eq("user_id", userId).maybeSingle(),
    supabase
      .from("section_videos")
      .select("video_id, sections!inner(plan_id)")
      .eq("video_id", videoId)
      .eq("sections.plan_id", planId)
      .limit(1),
  ]);
  if (plan.error || video.error) throw new Error("Could not check the plan.");
  return { status: plan.data?.status ?? null, videoInPlan: video.data.length > 0 };
}

/** Saves a note (one per student, video and plan). The content has been validated already. */
export async function upsertNote(userId: string, planId: string, videoId: string, content: NonNullable<Json>, timestamps: number[]) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notes")
    .upsert(
      { user_id: userId, plan_id: planId, video_id: videoId, content, referenced_timestamps: timestamps },
      { onConflict: "user_id,video_id,plan_id" },
    )
    .select("updated_at")
    .single();
  if (error) throw refused(error.code);
  return data.updated_at;
}
