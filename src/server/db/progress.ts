import { createClient } from "./supabase-server";

/**
 * Progress writes for the learning hub, with the student's own session (RLS applies).
 * The database also checks that the plan is active and the video is in it, and sets the
 * completion time itself (migration 20261215090000).
 */

/** The database refused a progress write. */
export class ProgressRefusedError extends Error {
  constructor(readonly reason: "not_active" | "not_in_plan" | "failed") {
    super(`Progress write refused: ${reason}`);
    this.name = "ProgressRefusedError";
  }
}

function refused(code: string | undefined): ProgressRefusedError {
  if (code === "PL005") return new ProgressRefusedError("not_active");
  if (code === "PL006") return new ProgressRefusedError("not_in_plan");
  // Error code only; never row data.
  console.error("[db] progress write failed", code ?? "unknown");
  return new ProgressRefusedError("failed");
}

const KEY = "user_id,video_id,plan_id";

/** Saves where the student stopped. Leaves the completion as it is. */
export async function savePosition(userId: string, planId: string, videoId: string, seconds: number) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("progress")
    .upsert({ user_id: userId, plan_id: planId, video_id: videoId, position_seconds: seconds }, { onConflict: KEY });
  if (error) throw refused(error.code);
}

/**
 * Marks a video done. Marking it again keeps the first completion time (the database
 * ignores the time sent here). Returns whether this call was the first completion.
 */
export async function markVideoDone(userId: string, planId: string, videoId: string) {
  const supabase = await createClient();
  const before = await supabase
    .from("progress")
    .select("completed_at")
    .eq("user_id", userId)
    .eq("plan_id", planId)
    .eq("video_id", videoId)
    .maybeSingle();
  if (before.error) throw refused(before.error.code);

  const { data, error } = await supabase
    .from("progress")
    .upsert(
      { user_id: userId, plan_id: planId, video_id: videoId, completed_at: new Date().toISOString() },
      { onConflict: KEY },
    )
    .select("completed_at")
    .single();
  if (error) throw refused(error.code);
  return { firstTime: !before.data?.completed_at, completedAt: data.completed_at };
}
