/**
 * Learning hub rules: the order videos are studied in, where a video resumes, when to save
 * the playback position, and when a video counts as done. Pure, so the server and the
 * player share the same rules.
 */

/** The hub page for one video of a plan. */
export const watchHref = (planId: string, videoId: string) =>
  `/plans/${encodeURIComponent(planId)}/watch/${encodeURIComponent(videoId)}`;

/** The hub page for one video, starting at a moment (a note's timestamp). */
export const watchAtHref = (planId: string, videoId: string, seconds: number) =>
  `${watchHref(planId, videoId)}?t=${Math.max(0, Math.floor(seconds))}`;

/**
 * The start time asked for in the hub's address (`?t=156`), or null to use the saved
 * position. Only whole seconds within the video are accepted.
 */
export function startFromQuery(t: string | string[] | undefined, durationSeconds: number): number | null {
  if (typeof t !== "string" || !/^\d{1,6}$/.test(t)) return null;
  const seconds = Number(t);
  if (durationSeconds > 0 && seconds >= durationSeconds) return null;
  return seconds;
}

export interface HubSection {
  id: string;
  name: string;
  videoIds: string[];
}

/** The plan's videos in study order (section by section), each once. */
export function studyOrder(sections: HubSection[]): string[] {
  return [...new Set(sections.flatMap((s) => s.videoIds))];
}

export interface Neighbours {
  previous: string | null;
  next: string | null;
  /** 1-based position of the video in the plan, and how many videos there are. */
  index: number;
  total: number;
}

/** Previous and next video in study order; null if the video is not in the plan. */
export function neighbours(order: string[], videoId: string): Neighbours | null {
  const i = order.indexOf(videoId);
  if (i === -1) return null;
  return {
    previous: i > 0 ? order[i - 1] : null,
    next: i < order.length - 1 ? order[i + 1] : null,
    index: i + 1,
    total: order.length,
  };
}

/** The first video after this one, in study order, that is not done (wrapping to earlier ones). */
export function nextUnfinished(order: string[], videoId: string, done: ReadonlySet<string>): string | null {
  const i = order.indexOf(videoId);
  const after = [...order.slice(i + 1), ...order.slice(0, Math.max(i, 0))];
  return after.find((id) => !done.has(id)) ?? null;
}

/** Positions this close to the start are not worth resuming from. */
export const RESUME_MIN_SECONDS = 5;
/** Positions this close to the end start the video again from the beginning. */
export const RESUME_END_MARGIN_SECONDS = 15;

/** Where the player starts: the saved position, unless it is near the start or the end. */
export function resumeAt(savedSeconds: number, durationSeconds: number): number {
  const saved = Math.floor(savedSeconds);
  if (!Number.isFinite(saved) || saved < RESUME_MIN_SECONDS) return 0;
  if (durationSeconds > 0 && saved >= durationSeconds - RESUME_END_MARGIN_SECONDS) return 0;
  return saved;
}

/** While playing, the position is saved after it has moved this far from the last save. */
export const SAVE_EVERY_SECONDS = 15;

export type PlayerMoment = "playing" | "paused" | "ended" | "leaving";

/**
 * Whether to save the position now. On pause or when leaving the page, save any change;
 * while playing, only every SAVE_EVERY_SECONDS so the database is not written every second.
 * When the video ends, completion is saved instead.
 */
export function shouldSavePosition(moment: PlayerMoment, currentSeconds: number, lastSavedSeconds: number): boolean {
  const current = Math.floor(currentSeconds);
  if (!Number.isFinite(current) || current < 0) return false;
  if (moment === "ended") return false;
  const moved = Math.abs(current - lastSavedSeconds);
  if (moment === "playing") return moved >= SAVE_EVERY_SECONDS;
  return moved >= 1;
}

export type CompletionTrigger = "button" | "ended";

/**
 * Whether this event marks the video done. A video counts as done when the student presses
 * "Mark as complete" or playback reaches the end. A video already done stays done, and
 * marking it again changes nothing (the database keeps the first completion time).
 */
export function completes(trigger: CompletionTrigger, alreadyDone: boolean): boolean {
  if (alreadyDone) return false;
  return trigger === "button" || trigger === "ended";
}

export interface SidebarVideo {
  id: string;
  done: boolean;
  current: boolean;
}

export interface SidebarSection {
  id: string;
  name: string;
  done: number;
  total: number;
  /** Whether this section holds the video being watched, so it starts expanded. */
  open: boolean;
  videos: SidebarVideo[];
}

export function sidebar(sections: HubSection[], done: ReadonlySet<string>, currentId: string): SidebarSection[] {
  return sections.map((s) => ({
    id: s.id,
    name: s.name,
    done: s.videoIds.filter((id) => done.has(id)).length,
    total: s.videoIds.length,
    open: s.videoIds.includes(currentId),
    videos: s.videoIds.map((id) => ({ id, done: done.has(id), current: id === currentId })),
  }));
}

export type HubEntry = { kind: "open" } | { kind: "redirect"; to: string } | { kind: "not_found" };

/**
 * Whether the hub opens a video. A plan that is not active sends the student to its page
 * (hubRedirect, the plan-status rules); a video that is not in the plan is a 404.
 */
export function hubEntry(redirectTo: string | null, order: string[], videoId: string): HubEntry {
  if (redirectTo) return { kind: "redirect", to: redirectTo };
  if (!order.includes(videoId)) return { kind: "not_found" };
  return { kind: "open" };
}
