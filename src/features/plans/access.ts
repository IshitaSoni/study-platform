import { availableActions, type PlanAction, type PlanStatus } from "./status";

/**
 * What a student can do with a plan in each status. Pure; the server reads it when it
 * renders a plan page, and the hub (part 2) will read it before opening a video.
 * Reads are never blocked in row-level security: a student's own data stays readable in
 * every status, and these locks are applied by the server.
 *
 *   active     full overview, hub open, Pause and Finish
 *   paused     read-only overview with a note and Resume; hub routes go back to the overview
 *   completed  read-only summary; no hub, no Continue, no actions. Reopening a finished plan
 *              is a future paid feature.
 *   abandoned  not used by the app; treated like completed
 * Notes stay readable and exportable in every status.
 */

export interface PlanAccess {
  /** Which plan page to render. */
  view: "overview" | "summary";
  /** Whether the student can study in the hub (open videos, mark them done). */
  hub: boolean;
  /** Whether the overview offers Continue (into the hub). */
  continueButton: boolean;
  /** Status buttons, in display order. */
  actions: PlanAction[];
  /** A note shown at the top of the page, if any. */
  notice: string | null;
  notes: { read: true; export: true };
}

export const PAUSED_NOTICE = "This plan is paused. Resume it to keep studying.";

const NOTES = { read: true, export: true } as const;

export function planAccess(status: PlanStatus): PlanAccess {
  switch (status) {
    case "active":
      return { view: "overview", hub: true, continueButton: true, actions: availableActions(status), notice: null, notes: NOTES };
    case "paused":
      return { view: "overview", hub: false, continueButton: false, actions: availableActions(status), notice: PAUSED_NOTICE, notes: NOTES };
    case "completed":
    case "abandoned":
      return { view: "summary", hub: false, continueButton: false, actions: [], notice: null, notes: NOTES };
  }
}

/** Where a hub route sends the student instead of opening, or null if the hub is open. */
export function hubRedirect(status: PlanStatus, planId: string): string | null {
  return planAccess(status).hub ? null : `/plans/${planId}`;
}
