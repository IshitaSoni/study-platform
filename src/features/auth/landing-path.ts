import "server-only";
import { hasAnyPlan } from "@/server/db/plans";
import { postSignInPath } from "./post-sign-in";

/** Where this signed-in student lands (postSignInPath), checked on the server. */
export async function landingPathFor(userId: string, next?: string | null) {
  let anyPlan = true;
  try {
    anyPlan = await hasAnyPlan(userId);
  } catch {
    // If the check fails, the dashboard is the safe default: it shows the empty state too.
  }
  return postSignInPath(next, anyPlan);
}
