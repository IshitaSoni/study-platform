import "server-only";
import { z } from "zod";
import { studentTimeZone } from "@/features/plans/local-today";
import { listNotes } from "@/server/db/notes";
import { getPlanDetail } from "@/server/db/plans";
import { groupPlanNotes } from "./grouping";

/**
 * A plan's notes for the notes page and the Markdown export, read with the student's own
 * session (RLS applies). Null for a malformed id, a missing plan or another student's plan,
 * so callers give the same 404 for all three. Readable in every plan status.
 */
export async function loadPlanNotes(userId: string, planId: string) {
  if (!z.uuid().safeParse(planId).success) return null;
  const [detail, notes, timeZone] = await Promise.all([
    getPlanDetail(userId, planId),
    listNotes(userId, planId),
    studentTimeZone(userId),
  ]);
  if (!detail) return null;
  return {
    plan: { id: detail.plan.id, subject: detail.plan.subject, status: detail.plan.status },
    groups: groupPlanNotes(detail.sections, notes),
    timeZone,
  };
}

export type PlanNotes = NonNullable<Awaited<ReturnType<typeof loadPlanNotes>>>;
