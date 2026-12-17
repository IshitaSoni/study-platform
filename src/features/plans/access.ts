import type { ActivePlanRef } from "./start-gate";
import { availableActions, type PlanAction, type PlanStatus } from "./status";

/**
 * What a student can do with a plan in each status. Pure; the server reads it when it
 * renders a plan page, and the hub (part 2) will read it before opening a video.
 * Reads are never blocked in row-level security: a student's own data stays readable in
 * every status, and these locks are applied by the server.
 *
 *   active     full overview: day-by-day list with YouTube links; hub open; Pause and Finish
 *   paused     read-only overview with a note and Resume. Sections are fully visible, but
 *              the day-by-day list is a locked teaser: the first TEASER_DAYS days, titles
 *              as plain text; the rest is not sent to the browser at all. Hub routes go
 *              back to the overview.
 *   completed  read-only summary: no day-by-day list, no hub, no Continue, no actions.
 *              Reopening a finished plan is a future paid feature.
 *   abandoned  not used by the app; treated like completed
 * Progress, plan details, sections and notes (read and export) are visible in every status.
 */

/** Days shown in a paused plan's locked teaser. */
export const TEASER_DAYS = 3;

export interface PlanAccess {
  /** Which plan page to render. */
  view: "overview" | "summary";
  /** The day-by-day list: all of it, the locked teaser, or nothing. */
  schedule: "full" | "teaser" | "none";
  /** Whether video titles in today's goal and the day-by-day list open the video in the hub. */
  hubLinks: boolean;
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
      return {
        view: "overview",
        schedule: "full",
        hubLinks: true,
        hub: true,
        continueButton: true,
        actions: availableActions(status),
        notice: null,
        notes: NOTES,
      };
    case "paused":
      return {
        view: "overview",
        schedule: "teaser",
        hubLinks: false,
        hub: false,
        continueButton: false,
        actions: availableActions(status),
        notice: PAUSED_NOTICE,
        notes: NOTES,
      };
    case "completed":
    case "abandoned":
      return {
        view: "summary",
        schedule: "none",
        hubLinks: false,
        hub: false,
        continueButton: false,
        actions: [],
        notice: null,
        notes: NOTES,
      };
  }
}

/**
 * The days of the day-by-day list a student may see. Only these are rendered, so the rest
 * of a paused plan never reaches the browser.
 */
export function visibleDays<T>(access: PlanAccess, days: T[]): T[] {
  if (access.schedule === "full") return days;
  if (access.schedule === "teaser") return days.slice(0, TEASER_DAYS);
  return [];
}

export const LOCKED_SCHEDULE_TEXT = "The day-by-day plan is locked until you resume this plan.";

/** The button over a paused plan's teaser: a switch if another plan is active. */
export function resumeButtonLabel(otherActivePlan: ActivePlanRef | null): string {
  return otherActivePlan ? "Switch to this plan to resume" : "Resume this plan";
}

/** Where a hub route sends the student instead of opening, or null if the hub is open. */
export function hubRedirect(status: PlanStatus, planId: string): string | null {
  return planAccess(status).hub ? null : `/plans/${planId}`;
}
