import "server-only";
import { listActivePlans } from "@/server/db/plans";
import { checkStartGate, type StartGate } from "./start-gate";

/** The start gate for a verified student, read with their own session. Everyone is free for now. */
export async function startGateFor(userId: string): Promise<StartGate> {
  return checkStartGate("free", await listActivePlans(userId));
}
