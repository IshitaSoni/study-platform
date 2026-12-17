import Link from "next/link";
import { watchHref } from "@/features/hub/playback";
import type { PlanDetail } from "@/server/db/plans";
import { LOCKED_SCHEDULE_TEXT } from "./access";
import { ItemStateBadge } from "./badges";
import { formatDuration, formatShortDate, formatTimestamp } from "./format";
import { itemState, type DayGoal, type ItemState, type ScheduleContext, type ScheduledItem } from "./overview";
import { ResumeOverlayButton } from "./plan-actions-panel";

export type PlanVideo = PlanDetail["sections"][number]["videos"][number];
/** The plan's videos by id, as loaded for its page. */
export type VideoMap = Map<string, PlanVideo>;


/** Day goals of a loaded plan, in the shape the pure functions use. */
export function toDayGoals(detail: PlanDetail): DayGoal[] {
  return detail.dayGoals.map((goal) => ({
    id: goal.id,
    date: goal.goal_date,
    isBuffer: goal.is_buffer_day,
    quizSectionId: goal.quiz_section_id,
    items: goal.day_goal_videos.map((v) => ({
      videoId: v.video_id,
      startSeconds: v.start_seconds,
      endSeconds: v.end_seconds,
    })),
  }));
}

/**
 * One scheduled video: title linked to the hub (which links on to YouTube), its part or
 * length, and its state. Only active plans list videos this way (planAccess.hubLinks).
 */
export function VideoLine({
  href,
  item,
  video,
  state,
  date,
}: {
  /** The hub page for this video. */
  href: string;
  item: ScheduledItem;
  video: PlanVideo;
  state: ItemState;
  /** Shown for catch-up videos, which come from earlier days. */
  date?: string;
}) {
  const part = item.startSeconds !== null && item.endSeconds !== null;
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 py-1">
      <span className="min-w-0 break-words">
        <Link
          href={href}
          className="rounded underline underline-offset-4 outline-none hover:decoration-2 focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {video.title}
        </Link>{" "}
        <span className="text-sm text-muted-foreground">
          (
          {part
            ? `part ${formatTimestamp(item.startSeconds!)} to ${formatTimestamp(item.endSeconds!)}`
            : formatDuration(video.duration_seconds)}
          {date && `, from ${formatShortDate(date)}`})
        </span>
      </span>
      <ItemStateBadge state={state} />
    </li>
  );
}

/** Every day of the plan, with each video's state, catch-up days and quiz days. */
export function DayByDay({
  planId,
  goals,
  videos,
  sectionNames,
  done,
  ctx,
}: {
  planId: string;
  goals: DayGoal[];
  videos: VideoMap;
  sectionNames: Map<string, string>;
  done: ReadonlySet<string>;
  ctx: ScheduleContext;
}) {
  return (
    <ol className="grid gap-2">
      {goals.map((goal) => {
        const isToday = ctx.status === "active" && goal.date === ctx.today;
        return (
          <li
            key={goal.id}
            aria-current={isToday ? "date" : undefined}
            className={isToday ? "rounded-lg border-2 border-primary p-3" : "rounded-lg border p-3"}
          >
            <p className="flex flex-wrap items-center gap-x-2 font-medium">
              {formatShortDate(goal.date)}
              {isToday && <span className="text-sm font-semibold">· Today</span>}
              {goal.isBuffer && <span className="text-sm font-semibold">· Catch-up day</span>}
            </p>
            {goal.isBuffer ? (
              <p className="text-sm">Catch up on anything left over and revise. No new videos.</p>
            ) : (
              <ul className="divide-y">
                {goal.items.map((item, index) => {
                  const video = videos.get(item.videoId);
                  if (!video) return null;
                  return (
                    <VideoLine
                      key={index}
                      href={watchHref(planId, item.videoId)}
                      item={item}
                      video={video}
                      state={itemState(goal.date, done.has(item.videoId), ctx)}
                    />
                  );
                })}
              </ul>
            )}
            {goal.quizSectionId && sectionNames.has(goal.quizSectionId) && (
              <p className="mt-1 text-sm font-medium">Quiz: {sectionNames.get(goal.quizSectionId)}</p>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Sections with their quiz day and how many videos are done. */
export function SectionList({
  sections,
  done,
  quizDay,
}: {
  sections: PlanDetail["sections"];
  done: ReadonlySet<string>;
  quizDay: Map<string, string>;
}) {
  return (
    <ol className="grid gap-2">
      {sections.map((section) => {
        const sectionDone = section.videos.filter((v) => done.has(v.id)).length;
        const quiz = quizDay.get(section.id);
        return (
          <li key={section.id} className="rounded-lg border p-3">
            <p className="font-medium break-words">{section.name}</p>
            <p className="text-sm text-muted-foreground">
              {sectionDone} of {section.videos.length} videos done
              {quiz && ` · Quiz on ${formatShortDate(quiz)}`}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * A paused plan's day-by-day list, locked: only the days given (the caller passes just the
 * first few, so the rest is never rendered), titles as plain text, fading out under a CSS
 * mask (the text itself keeps full colour). Hidden from screen readers, which get one line
 * instead; the button over the fade opens the Resume confirmation.
 */
export function LockedTeaser({
  goals,
  videos,
  sectionNames,
  buttonLabel,
}: {
  goals: DayGoal[];
  videos: VideoMap;
  sectionNames: Map<string, string>;
  buttonLabel: string;
}) {
  const fade = "linear-gradient(to bottom, #000 35%, transparent 92%)";
  return (
    <div className="relative">
      <p className="sr-only">{LOCKED_SCHEDULE_TEXT}</p>
      <ol
        aria-hidden="true"
        inert
        className="grid min-h-48 gap-2 pb-20 select-none"
        style={{ maskImage: fade, WebkitMaskImage: fade }}
      >
        {goals.map((goal) => (
          <li key={goal.id} className="rounded-lg border p-3">
            <p className="font-medium">
              {formatShortDate(goal.date)}
              {goal.isBuffer && " · Catch-up day"}
            </p>
            {goal.isBuffer ? (
              <p className="text-sm">Catch up on anything left over and revise. No new videos.</p>
            ) : (
              <ul className="text-sm">
                {goal.items.map((item, index) => (
                  <li key={index}>{videos.get(item.videoId)?.title}</li>
                ))}
              </ul>
            )}
            {goal.quizSectionId && sectionNames.has(goal.quizSectionId) && (
              <p className="mt-1 text-sm">Quiz: {sectionNames.get(goal.quizSectionId)}</p>
            )}
          </li>
        ))}
      </ol>
      <div className="absolute inset-x-0 bottom-4 flex justify-center px-4">
        <ResumeOverlayButton label={buttonLabel} />
      </div>
    </div>
  );
}
