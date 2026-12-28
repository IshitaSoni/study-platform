import type { DateString } from "@/lib/dates";
import { checkSections, type SectionDraft } from "./sections";
import {
  buildSchedule,
  type DayPlan,
  type Schedule,
  type ScheduleSection,
  type ScheduleVideo,
} from "./scheduler";

/**
 * Turns a playlist, its sections and the student's choices into a final schedule.
 * Pure: the server runs this for the preview and again when saving, so the browser
 * never supplies a schedule.
 */

export interface PlanVideo extends ScheduleVideo {
  title: string;
}

export interface BuildPlanInput {
  videos: PlanVideo[];
  /** Sections as proposed (by AI or by the even-split fallback). */
  sections: SectionDraft[];
  /** Indexes into `sections` that the student chose to leave out. */
  skipped: number[];
  startDate: DateString;
  durationDays: number;
  dailyMinutes: number;
}

export interface FinalSection extends ScheduleSection {
  /** Indexes of the proposed sections this one was made from (more than one when merged). */
  from: number[];
}

export interface BuiltPlan {
  sections: FinalSection[];
  videos: PlanVideo[];
  schedule: Schedule;
}

export type BuildResult = { ok: true; plan: BuiltPlan } | { ok: false; reason: string };

const MAX_NAME_LENGTH = 80;

function joinNames(a: string, b: string): string {
  if (a === b) return a;
  const joined = `${a} & ${b}`;
  return joined.length <= MAX_NAME_LENGTH ? joined : `${joined.slice(0, MAX_NAME_LENGTH - 1)}…`;
}

export function buildPlan(input: BuildPlanInput): BuildResult {
  const check = checkSections(input.videos, input.sections);
  if (!check.ok) return { ok: false, reason: check.reason };

  const skipped = new Set(input.skipped);
  if (input.skipped.some((i) => !Number.isInteger(i) || i < 0 || i >= input.sections.length)) {
    return { ok: false, reason: "unknown section" };
  }

  const kept = input.sections.flatMap((section, index) =>
    skipped.has(index) ? [] : [{ ...section, index }],
  );
  if (kept.length === 0) return { ok: false, reason: "at least one section must stay in the plan" };

  const keptIds = new Set(kept.flatMap((s) => s.videoIds));
  const videos = input.videos.filter((v) => keptIds.has(v.id));
  const draft: FinalSection[] = kept.map((s) => ({
    key: `s${s.index}`,
    name: s.name.trim(),
    videoIds: s.videoIds,
    from: [s.index],
  }));

  const base = {
    videos,
    startDate: input.startDate,
    durationDays: input.durationDays,
    dailyMinutes: input.dailyMinutes,
  };

  // A day holds one quiz slot. Sections that end on the same day are merged into one.
  // Where videos fall on days does not depend on the sections, so one pass is enough.
  const first = buildSchedule({ ...base, sections: draft });
  const quizDay = new Map<string, number>();
  for (const day of first.days) for (const key of day.quizSectionKeys) quizDay.set(key, day.dayNumber);

  const sections: FinalSection[] = [];
  for (const section of draft) {
    const previous = sections[sections.length - 1];
    if (previous && quizDay.get(previous.key) === quizDay.get(section.key)) {
      previous.name = joinNames(previous.name, section.name);
      previous.videoIds = [...previous.videoIds, ...section.videoIds];
      previous.from = [...previous.from, ...section.from];
    } else {
      sections.push({ ...section });
    }
  }

  return { ok: true, plan: { sections, videos, schedule: buildSchedule({ ...base, sections }) } };
}

/** How many sections to ask the model for: about one per six videos, between 3 and 8. */
export function targetSectionCount(videoCount: number): number {
  return Math.min(8, Math.max(3, Math.round(videoCount / 6)));
}

// ---------------------------------------------------------------------------
// Rows to save. Ids are passed in so this stays pure and testable.

export interface SectionRow {
  id: string;
  name: string;
  position: number;
}
export interface SectionVideoRow {
  section_id: string;
  video: string; // YouTube video id; the caller swaps it for the catalogue row id
  position: number;
}
export interface DayGoalRow {
  id: string;
  section_id: string | null;
  goal_date: DateString;
  is_buffer_day: boolean;
  quiz_section_id: string | null;
}
export interface DayGoalVideoRow {
  day_goal_id: string;
  video: string;
  position: number;
  start_seconds: number | null;
  end_seconds: number | null;
}

export interface PlanRows {
  sections: SectionRow[];
  sectionVideos: SectionVideoRow[];
  dayGoals: DayGoalRow[];
  dayGoalVideos: DayGoalVideoRow[];
}

export function planRows(plan: BuiltPlan, newId: () => string): PlanRows {
  const sectionIds = new Map<string, string>();
  const sections: SectionRow[] = [];
  const sectionVideos: SectionVideoRow[] = [];
  const sectionOfVideo = new Map<string, string>();

  plan.sections.forEach((section, position) => {
    const id = newId();
    sectionIds.set(section.key, id);
    sections.push({ id, name: section.name, position });
    section.videoIds.forEach((video, i) => {
      sectionVideos.push({ section_id: id, video, position: i });
      sectionOfVideo.set(video, id);
    });
  });

  const { dayGoals, dayGoalVideos } = dayGoalRows(plan.schedule.days, sectionOfVideo, sectionIds, newId);
  return { sections, sectionVideos, dayGoals, dayGoalVideos };
}

/**
 * Day goals and their videos for scheduled days. `sectionOfVideo` maps a video to its
 * section row id, `sectionIds` maps a schedule section key to its section row id.
 * Used for a new plan and when a paused plan is resumed.
 */
export function dayGoalRows(
  days: DayPlan[],
  sectionOfVideo: Map<string, string>,
  sectionIds: Map<string, string>,
  newId: () => string,
): { dayGoals: DayGoalRow[]; dayGoalVideos: DayGoalVideoRow[] } {
  const doneSeconds = new Map<string, number>(); // seconds of each video already placed on earlier days
  const dayGoals: DayGoalRow[] = [];
  const dayGoalVideos: DayGoalVideoRow[] = [];

  for (const day of days) {
    const id = newId();
    dayGoals.push({
      id,
      section_id: day.items.length > 0 ? (sectionOfVideo.get(day.items[0].videoId) ?? null) : null,
      goal_date: day.date,
      is_buffer_day: day.kind === "buffer",
      // One quiz a day (sections ending on the same day were merged).
      quiz_section_id: day.quizSectionKeys.length > 0 ? (sectionIds.get(day.quizSectionKeys[0]) ?? null) : null,
    });
    day.items.forEach((item, position) => {
      const before = doneSeconds.get(item.videoId) ?? 0;
      doneSeconds.set(item.videoId, before + item.seconds);
      const whole = item.parts === 1;
      dayGoalVideos.push({
        day_goal_id: id,
        video: item.videoId,
        position,
        start_seconds: whole ? null : before,
        end_seconds: whole ? null : before + item.seconds,
      });
    });
  }

  return { dayGoals, dayGoalVideos };
}

// ---------------------------------------------------------------------------
// What the preview screen shows.

export interface ShortfallOptions {
  /** Make the plan this many days long. Null if that is over the 365-day limit. */
  extendToDays: number | null;
  /** Study this many minutes a day. Null if none up to the 600-minute limit would do. */
  dailyMinutes: number | null;
}

export interface PreviewDay {
  dayNumber: number;
  date: DateString;
  kind: DayPlan["kind"];
  items: { videoId: string; title: string; seconds: number; part: number; parts: number }[];
  quizSections: string[];
}

export interface PlanPreviewData {
  fits: boolean;
  daysNeeded: number;
  daysAvailable: number;
  totalSeconds: number;
  endDate: DateString;
  sections: { name: string; videoCount: number; seconds: number; quizDay: number | null }[];
  days: PreviewDay[];
  options: ShortfallOptions | null;
}

export const MAX_DURATION_DAYS = 365;
export const MAX_DAILY_MINUTES = 600;

function shortfallOptions(schedule: Schedule): ShortfallOptions | null {
  const shortfall = schedule.shortfall;
  return shortfall
    ? {
        extendToDays: schedule.daysNeeded <= MAX_DURATION_DAYS ? schedule.daysNeeded : null,
        dailyMinutes:
          shortfall.requiredDailyMinutes !== null && shortfall.requiredDailyMinutes <= MAX_DAILY_MINUTES
            ? shortfall.requiredDailyMinutes
            : null,
      }
    : null;
}

export interface SelectionInput {
  /** Each proposed section's video lengths in seconds, in playlist order. */
  sections: { videoSeconds: number[] }[];
  skipped: number[];
  durationDays: number;
  dailyMinutes: number;
}

export interface SelectionTotals {
  sectionCount: number;
  videoCount: number;
  totalSeconds: number;
  /** Null when no section is chosen. */
  fits: boolean | null;
  daysNeeded: number;
  daysAvailable: number;
  options: ShortfallOptions | null;
}

/**
 * The totals for a choice of sections, worked out in the browser as the student ticks boxes:
 * no server or AI call. Uses the same scheduler as the server, so the days needed, "fits" and
 * the quick fixes match what the server will build. Where videos fall on days does not depend
 * on the section boundaries, so one section is enough here.
 */
export function selectionTotals(input: SelectionInput): SelectionTotals {
  const skipped = new Set(input.skipped);
  const kept = input.sections.filter((_, index) => !skipped.has(index));
  const seconds = kept.flatMap((s) => s.videoSeconds).filter((s) => s > 0);
  const empty = { sectionCount: kept.length, videoCount: seconds.length, totalSeconds: 0, fits: null, daysNeeded: 0, daysAvailable: input.durationDays, options: null };
  if (seconds.length === 0) return empty;
  const videos = seconds.map((durationSec, i) => ({ id: `v${i}`, durationSec }));
  const schedule = buildSchedule({
    videos,
    sections: [{ key: "all", name: "All", videoIds: videos.map((v) => v.id) }],
    startDate: "2000-01-01",
    durationDays: input.durationDays,
    dailyMinutes: input.dailyMinutes,
  });
  return {
    sectionCount: kept.length,
    videoCount: seconds.length,
    totalSeconds: schedule.totalSeconds,
    fits: schedule.fits,
    daysNeeded: schedule.daysNeeded,
    daysAvailable: schedule.daysAvailable,
    options: shortfallOptions(schedule),
  };
}

export function previewData(plan: BuiltPlan): PlanPreviewData {
  const { schedule } = plan;
  const titles = new Map(plan.videos.map((v) => [v.id, v.title]));
  const durations = new Map(plan.videos.map((v) => [v.id, v.durationSec]));
  const names = new Map(plan.sections.map((s) => [s.key, s.name]));
  const quizDays = new Map<string, number>();
  for (const day of schedule.days) for (const key of day.quizSectionKeys) quizDays.set(key, day.dayNumber);

  const options = shortfallOptions(schedule);

  return {
    fits: schedule.fits,
    daysNeeded: schedule.daysNeeded,
    daysAvailable: schedule.daysAvailable,
    totalSeconds: schedule.totalSeconds,
    endDate: schedule.days[schedule.days.length - 1].date,
    sections: plan.sections.map((section) => ({
      name: section.name,
      videoCount: section.videoIds.length,
      seconds: section.videoIds.reduce((sum, id) => sum + (durations.get(id) ?? 0), 0),
      quizDay: quizDays.get(section.key) ?? null,
    })),
    days: schedule.days.map((day) => ({
      dayNumber: day.dayNumber,
      date: day.date,
      kind: day.kind,
      items: day.items.map((item) => ({
        videoId: item.videoId,
        title: titles.get(item.videoId) ?? "Video",
        seconds: item.seconds,
        part: item.part,
        parts: item.parts,
      })),
      quizSections: day.quizSectionKeys.map((key) => names.get(key) ?? "Section"),
    })),
    options,
  };
}
