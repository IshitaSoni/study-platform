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

/** A student's active plans, oldest first (read with their own session). */
export async function listActivePlans(userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("plans")
    .select("id, subject")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("created_at", { ascending: true });
  if (error) throw new Error("Could not check your plans.");
  return data;
}

/** The database refused a second active plan (unique index plans_one_active_per_user). */
export class ActivePlanLimitError extends Error {
  constructor() {
    super("Active plan limit reached");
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
    if (planError.code === "23505") throw new ActivePlanLimitError();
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
