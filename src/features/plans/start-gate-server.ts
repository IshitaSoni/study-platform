import "server-only";
import { listSavedPlans } from "@/server/db/plans";
import { checkStartGate, type StartGate } from "./start-gate";

/** The start gate for a verified student, read with their own session. Everyone is free for now. */
export async function startGateFor(userId: string): Promise<StartGate> {
  const saved = await listSavedPlans(userId);
  const active = saved.filter((p) => p.status === "active").map(({ id, subject }) => ({ id, subject }));
  return checkStartGate("free", active, saved.length);
}
