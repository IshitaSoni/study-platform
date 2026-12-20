import { createClient } from "./supabase-server";

/** Supabase returns at most this many rows per request. */
const PAGE = 1000;

async function readAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { code?: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    if (error || !data) {
      // Error code only; never row data.
      console.error("[db] streak read failed", error?.code ?? "unknown");
      throw new Error("Could not load your streak.");
    }
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

/**
 * What streaks are worked out from, for all of a student's plans, read with their own
 * session (RLS applies): the plans, newest first, with their number of videos; their status
 * history, oldest first; and the day each completed video counts for.
 */
export async function listStreakHistory(userId: string) {
  const supabase = await createClient();
  const [plans, changes, completed] = await Promise.all([
    readAll((from, to) =>
      supabase
        .from("plans")
        .select("id, subject, status, sections!sections_plan_id_fkey(section_videos(count))")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    readAll((from, to) =>
      supabase.from("plan_status_changes").select("plan_id, status, changed_on").order("seq").range(from, to),
    ),
    readAll((from, to) =>
      supabase
        .from("progress")
        .select("plan_id, completed_on")
        .eq("user_id", userId)
        .not("completed_at", "is", null)
        .order("plan_id")
        .order("video_id")
        .range(from, to),
    ),
  ]);
  return {
    plans: plans.map(({ sections, ...plan }) => ({
      ...plan,
      videoCount: sections.reduce((sum, s) => sum + s.section_videos.reduce((n, v) => n + v.count, 0), 0),
    })),
    changes: changes.map((c) => ({ planId: c.plan_id, status: c.status, changedOn: c.changed_on })),
    completed: completed.flatMap((p) => (p.completed_on ? [{ planId: p.plan_id, day: p.completed_on }] : [])),
  };
}

export type StreakHistory = Awaited<ReturnType<typeof listStreakHistory>>;
