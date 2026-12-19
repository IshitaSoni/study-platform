import "server-only";
import type { DateString } from "@/lib/dates";
import { listStreakHistory } from "@/server/db/streaks";
import { toStreakPlans } from "./history";
import { buildStreaks } from "./streaks";

/** A student's streaks on `today`, worked out from their history with their own session. */
export async function loadStreaks(userId: string, today: DateString) {
  const history = await listStreakHistory(userId);
  return { list: history.plans, ...buildStreaks(toStreakPlans(history), today) };
}

export type LoadedStreaks = Awaited<ReturnType<typeof loadStreaks>>;
