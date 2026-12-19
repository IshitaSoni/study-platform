import "server-only";
import { listPlanCreationsSince, listSavedPlans } from "@/server/db/plans";
import { getTimezone } from "@/server/db/profiles";
import { isValidTimeZone } from "../auth/timezone";
import { NEW_PLAN_WINDOW_DAYS } from "./limits";
import { checkStartGate, type StartGate } from "./start-gate";

/**
 * The start gate for a verified student, read with their own session. Everyone is free for now.
 * `finishing` is a plan to count as finished already, for "Start your next plan".
 */
export async function startGateFor(userId: string, finishing?: string): Promise<StartGate> {
  const now = new Date();
  const since = new Date(now.getTime() - NEW_PLAN_WINDOW_DAYS * 86_400_000);
  const [allSaved, creations, timezone] = await Promise.all([
    listSavedPlans(userId),
    listPlanCreationsSince(userId, since),
    getTimezone(userId),
  ]);
  const saved = allSaved.filter((p) => p.id !== finishing);
  return checkStartGate({
    tier: "free",
    activePlans: saved.filter((p) => p.status === "active").map(({ id, subject }) => ({ id, subject })),
    savedPlanCount: saved.length,
    planCreations: creations,
    now,
    timeZone: timezone && isValidTimeZone(timezone) ? timezone : "UTC",
  });
}
