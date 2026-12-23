import type { TablesInsert } from "./types";
import { createClient } from "./supabase-server";

/** Plans of one student, read with their own session (RLS applies). */
export async function listPlans(userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("plans")
    .select("id, subject, level, status, start_date, duration_days")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw new Error("Could not load plans.");
  return data;
}

/** Whether a student has any plan, of any status (read with their own session). */
export async function hasAnyPlan(userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("plans").select("id").eq("user_id", userId).limit(1);
  if (error) throw new Error("Could not check your plans.");
  return data.length > 0;
}

/** A student's saved plans (active and paused), oldest first (read with their own session). */
export async function listSavedPlans(userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("plans")
    .select("id, subject, status")
    .eq("user_id", userId)
    .in("status", ["active", "paused"])
    .order("created_at", { ascending: true });
  if (error) throw new Error("Could not check your plans.");
  return data;
}

/** When a student's plans were created since `since` (any status, deleted plans included). */
export async function listPlanCreationsSince(userId: string, since: Date) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("plan_creations")
    .select("created_at")
    .eq("user_id", userId)
    .gt("created_at", since.toISOString());
  if (error) throw new Error("Could not check your plans.");
  return data.map((row) => new Date(row.created_at));
}

/**
 * The database refused a new plan: a second active plan (unique index
 * plans_one_active_per_user, 23505), a fourth saved plan (trigger, PL001) or a sixth
 * new plan in 30 days (trigger, PL004).
 */
export class ActivePlanLimitError extends Error {
  constructor() {
    super("Plan limit reached");
    this.name = "ActivePlanLimitError";
  }
}

export interface NewPlanTree {
  plan: Omit<TablesInsert<"plans">, "user_id"> & { id: string };
  sections: { id: string; name: string; position: number }[];
  /** `video` is the YouTube video id. */
  sectionVideos: { section_id: string; video: string; position: number }[];
  dayGoals: {
    id: string;
    section_id: string | null;
    goal_date: string;
    is_buffer_day: boolean;
    quiz_section_id: string | null;
  }[];
  dayGoalVideos: {
    day_goal_id: string;
    video: string;
    position: number;
    start_seconds: number | null;
    end_seconds: number | null;
  }[];
}

const CHUNK = 500;

function* chunks<T>(rows: T[]): Generator<T[]> {
  for (let i = 0; i < rows.length; i += CHUNK) yield rows.slice(i, i + CHUNK);
}

/**
 * Saves a plan and everything under it with the student's own session, so row-level
 * security applies to every row. It is several inserts, not one transaction, so if any step
 * fails the plan row is deleted again; the other rows go with it (they cascade).
 */
export async function createPlanTree(
  userId: string,
  tree: NewPlanTree,
  videoRowIds: Map<string, string>,
) {
  const supabase = await createClient();
  const videoRow = (youtubeId: string) => {
    const id = videoRowIds.get(youtubeId);
    if (!id) throw new Error("Could not save the plan.");
    return id;
  };

  const { error: planError } = await supabase
    .from("plans")
    .insert({ ...tree.plan, user_id: userId });
  if (planError) {
    if (["23505", "PL001", "PL004"].includes(planError.code)) throw new ActivePlanLimitError();
    throw new Error("Could not save the plan.");
  }

  try {
    const failed = () => new Error("Could not save the plan.");

    for (const rows of chunks(tree.sections.map((s) => ({ ...s, plan_id: tree.plan.id })))) {
      if ((await supabase.from("sections").insert(rows)).error) throw failed();
    }
    for (const rows of chunks(
      tree.sectionVideos.map(({ video, ...rest }) => ({ ...rest, video_id: videoRow(video) })),
    )) {
      if ((await supabase.from("section_videos").insert(rows)).error) throw failed();
    }
    for (const rows of chunks(tree.dayGoals.map((d) => ({ ...d, plan_id: tree.plan.id })))) {
      if ((await supabase.from("day_goals").insert(rows)).error) throw failed();
    }
    for (const rows of chunks(
      tree.dayGoalVideos.map(({ video, ...rest }) => ({ ...rest, video_id: videoRow(video) })),
    )) {
      if ((await supabase.from("day_goal_videos").insert(rows)).error) throw failed();
    }
  } catch (error) {
    // Undo: deleting the plan removes its sections, day goals and their videos.
    await supabase.from("plans").delete().eq("id", tree.plan.id);
    throw error;
  }
}

// ---------------------------------------------------------------------------
// One plan, for its page and for Pause / Resume / Mark as finished.

/** Everything the plan page shows, read with the student's own session. Null if not theirs. */
export async function getPlanDetail(userId: string, planId: string) {
  const supabase = await createClient();
  const [plan, sections, dayGoals, progress, notes, changes] = await Promise.all([
    supabase
      .from("plans")
      .select(
        "id, subject, level, status, start_date, duration_days, daily_minutes, playlist_id, playlists(title, youtube_playlist_id)",
      )
      .eq("id", planId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("sections")
      .select("id, name, position, section_videos(position, videos(id, youtube_video_id, title, duration_seconds))")
      .eq("plan_id", planId)
      .order("position"),
    supabase
      .from("day_goals")
      .select("id, goal_date, is_buffer_day, quiz_section_id, day_goal_videos(position, start_seconds, end_seconds, video_id)")
      .eq("plan_id", planId)
      .order("goal_date"),
    supabase.from("progress").select("video_id, completed_at, completed_on, position_seconds").eq("plan_id", planId),
    // Which videos have notes; the note content is never read here.
    supabase.from("notes").select("video_id").eq("plan_id", planId),
    supabase.from("plan_status_changes").select("status, changed_on").eq("plan_id", planId).order("seq"),
  ]);
  if (plan.error || sections.error || dayGoals.error || progress.error || notes.error || changes.error) {
    const failed = Object.entries({ plan, sections, dayGoals, progress, notes, changes })
      .filter(([, result]) => result.error)
      .map(([query, result]) => `${query}: ${result.error?.code ?? "unknown"}`);
    // Query names and Postgres error codes only; never row data or messages.
    // 42P01 / PGRST205 on "changes" means migration 20261209090000 has not been pushed.
    console.error("[db] getPlanDetail failed", failed.join(", "));
    throw new Error("Could not load the plan.");
  }
  if (!plan.data) return null;

  return {
    plan: plan.data,
    sections: sections.data.map((section) => ({
      id: section.id,
      name: section.name,
      videos: [...section.section_videos]
        .sort((a, b) => a.position - b.position)
        .flatMap((sv) => (sv.videos ? [sv.videos] : [])),
    })),
    dayGoals: dayGoals.data.map((goal) => ({
      ...goal,
      day_goal_videos: [...goal.day_goal_videos].sort((a, b) => a.position - b.position),
    })),
    completedVideoIds: new Set(progress.data.filter((p) => p.completed_at).map((p) => p.video_id)),
    /** The day each done video counts for, in the student's timezone, by video. */
    completedOn: new Map(
      progress.data.flatMap((p) => (p.completed_at && p.completed_on ? [[p.video_id, p.completed_on] as const] : [])),
    ),
    /** Where the student stopped in each video they have opened in the hub. */
    positions: new Map(progress.data.map((p) => [p.video_id, p.position_seconds])),
    videosWithNotes: new Set(notes.data.map((n) => n.video_id)),
    changes: changes.data.map((c) => ({ status: c.status, changedOn: c.changed_on })),
  };
}

export type PlanDetail = NonNullable<Awaited<ReturnType<typeof getPlanDetail>>>;

/** A student's plans other than `planId`, for the status rules. */
export async function listOtherPlans(userId: string, planId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("plans")
    .select("id, subject, status")
    .eq("user_id", userId)
    .neq("id", planId)
    .in("status", ["active", "paused"])
    .order("created_at", { ascending: true });
  if (error) throw new Error("Could not check your plans.");
  return data;
}

/** The database refused a status change (see the plan_status_changes migration). */
export class PlanStatusRefusedError extends Error {
  constructor(readonly reason: "active_limit" | "not_allowed") {
    super(`Plan status change refused: ${reason}`);
    this.name = "PlanStatusRefusedError";
  }
}

/** Changes a plan's status (and length, when resuming makes it longer). The trigger checks the rules. */
export async function setPlanStatus(
  userId: string,
  planId: string,
  status: "active" | "paused" | "completed",
  durationDays?: number,
) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("plans")
    .update(durationDays === undefined ? { status } : { status, duration_days: durationDays })
    .eq("id", planId)
    .eq("user_id", userId)
    .select("id");
  if (error) {
    // PL002: change not allowed; PL003: a locked column (see 20261209100000_lock_plan_columns).
    if (error.code === "PL002" || error.code === "PL003") throw new PlanStatusRefusedError("not_allowed");
    if (error.code === "23505") throw new PlanStatusRefusedError("active_limit");
    throw new Error("Could not update the plan.");
  }
  if (data.length === 0) throw new PlanStatusRefusedError("not_allowed");
}

/**
 * Replaces a plan's day goals from `fromDate` on with a new schedule (for resuming).
 * Earlier days stay as they were. `video` in the rows is the catalogue row id.
 */
export async function replaceDayGoalsFrom(
  planId: string,
  fromDate: string,
  rows: Pick<NewPlanTree, "dayGoals" | "dayGoalVideos">,
) {
  const supabase = await createClient();
  const failed = () => new Error("Could not update the schedule.");
  const { error } = await supabase
    .from("day_goals")
    .delete()
    .eq("plan_id", planId)
    .gte("goal_date", fromDate);
  if (error) throw failed();
  for (const goals of chunks(rows.dayGoals.map((d) => ({ ...d, plan_id: planId })))) {
    if ((await supabase.from("day_goals").insert(goals)).error) throw failed();
  }
  for (const videos of chunks(rows.dayGoalVideos.map(({ video, ...rest }) => ({ ...rest, video_id: video })))) {
    if ((await supabase.from("day_goal_videos").insert(videos)).error) throw failed();
  }
}
