import { safeRedirectPath } from "./redirect";

/** Where a student with no plans starts. */
export const FIRST_PLAN_PATH = "/plans/new";
export const DASHBOARD_PATH = "/dashboard";

/** Targets that mean "wherever a signed-in student normally lands". */
const DEFAULT_TARGETS = new Set(["/", DASHBOARD_PATH]);

/**
 * Where a signed-in student goes after signing in, or when they open the home page.
 * A student who has never created a plan (no plans of any status) goes to the plan form;
 * everyone else goes to the dashboard. A specific page the student asked for (`next`) wins,
 * but only if it is a path inside this site (safeRedirectPath); anything else is ignored.
 */
export function postSignInPath(next: string | null | undefined, hasAnyPlan: boolean): string {
  const home = hasAnyPlan ? DASHBOARD_PATH : FIRST_PLAN_PATH;
  const requested = safeRedirectPath(next, home);
  const path = requested.split(/[?#]/)[0];
  return DEFAULT_TARGETS.has(path) ? home : requested;
}
