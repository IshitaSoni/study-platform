import { ChevronLeft, ChevronRight, CircleCheck, Circle } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { formatDuration } from "@/features/plans/format";
import { planProgress } from "@/features/plans/overview";
import { ProgressBlock } from "@/features/plans/plan-header";
import type { PlanDetail } from "@/server/db/plans";
import { NotesPanel } from "@/features/notes/notes-panel";
import type { NoteDoc } from "@/features/notes/content";
import { HubPlayer, type HubLink } from "./hub-player";
import { SplitDivider } from "./split-divider";
import { neighbours, nextUnfinished, resumeAt, sidebar, studyOrder, watchHref, type HubSection } from "./playback";

const linkClass = "rounded underline underline-offset-4 outline-none hover:decoration-2 focus-visible:ring-3 focus-visible:ring-ring/50";

const youtubeUrl = (youtubeId: string) => `https://www.youtube.com/watch?v=${encodeURIComponent(youtubeId)}`;

/** The hub's sections, in the shape the pure functions use. */
export function hubSections(detail: PlanDetail): HubSection[] {
  return detail.sections.map((s) => ({ id: s.id, name: s.name, videoIds: s.videos.map((v) => v.id) }));
}

/**
 * The learning hub for one video of an active plan: the YouTube player, Previous and Next,
 * a draggable divider and the notes editor below, and the course sidebar beside the video on wide screens
 * (below the notes on narrow ones). Render inside HubProvider. The caller has checked the plan is active and the video
 * is in it.
 */
/**
 * `startAt` is a moment asked for in the address (a note's timestamp, `?t=`); without it
 * the video resumes where the student stopped.
 */
export function HubView({
  detail,
  videoId,
  note,
  startAt = null,
}: {
  detail: PlanDetail;
  videoId: string;
  note: NoteDoc | null;
  startAt?: number | null;
}) {
  const { plan, completedVideoIds: done } = detail;
  const sections = hubSections(detail);
  const order = studyOrder(sections);
  const videos = new Map(detail.sections.flatMap((s) => s.videos).map((v) => [v.id, v]));
  const video = videos.get(videoId)!;
  const around = neighbours(order, videoId)!;
  const link = (id: string | null): HubLink | null => {
    const v = id ? videos.get(id) : undefined;
    return id && v ? { href: watchHref(plan.id, id), title: v.title } : null;
  };
  const currentSection = sections.find((s) => s.videoIds.includes(video.id));
  // Shown once every video of this video's section is done (after "Mark as complete" refreshes the page).
  const sectionFinished = currentSection !== undefined && currentSection.videoIds.every((id) => done.has(id));
  const previous = link(around.previous);
  const next = link(around.next);
  const progress = planProgress(order, done);

  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <Link href={`/plans/${plan.id}`} className={`${linkClass} inline-flex items-center gap-1 justify-self-start text-sm`}>
          <ChevronLeft aria-hidden="true" className="size-4" />
          Back to plan: {plan.subject}
        </Link>
        <ProgressBlock {...progress} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="grid min-w-0 gap-2">
          <section aria-labelledby="video-heading" className="grid gap-3">
            <div className="grid gap-1">
              <p className="text-sm text-muted-foreground">
                Video {around.index} of {around.total} · {formatDuration(video.duration_seconds)}
              </p>
              <h1 id="video-heading" className="text-xl font-bold tracking-tight break-words sm:text-2xl">
                {video.title}
              </h1>
            </div>

            <HubPlayer
              key={video.id}
              planId={plan.id}
              videoId={video.id}
              youtubeId={video.youtube_video_id}
              title={video.title}
              startSeconds={startAt ?? resumeAt(detail.positions.get(video.id) ?? 0, video.duration_seconds)}
              initiallyDone={done.has(video.id)}
              nextUnfinished={link(nextUnfinished(order, video.id, done))}
            />

            {sectionFinished && (
              <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border-2 border-primary p-3 font-medium">
                <span className="min-w-0 break-words">Section complete: {currentSection.name}.</span>
                <Link href={`/plans/${plan.id}#quizzes`} className={buttonVariants()}>
                  Take the quiz
                </Link>
              </p>
            )}

            {/* YouTube's rules: every video links back to its YouTube page. */}
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <a href={youtubeUrl(video.youtube_video_id)} target="_blank" rel="noopener noreferrer" className={linkClass}>
                Watch on YouTube
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              <Link href={`/plans/${plan.id}/notes`} className={linkClass}>
                All notes in this plan
              </Link>
            </p>

            <nav aria-label="Previous and next video" className="flex flex-wrap justify-between gap-3">
              {previous ? (
                <Link href={previous.href} className={buttonVariants({ variant: "outline" })}>
                  <ChevronLeft aria-hidden="true" />
                  Previous<span className="sr-only">: {previous.title}</span>
                </Link>
              ) : (
                <span />
              )}
              {next && (
                <Link href={next.href} className={buttonVariants({ variant: "outline" })}>
                  Next<span className="sr-only">: {next.title}</span>
                  <ChevronRight aria-hidden="true" />
                </Link>
              )}
            </nav>
          </section>

          <SplitDivider />

          <NotesPanel key={video.id} planId={plan.id} videoId={video.id} initialContent={note} />
        </div>

        <CourseSidebar planId={plan.id} sections={sections} videos={videos} done={done} currentId={video.id} />
      </div>
    </div>
  );
}

function CourseSidebar({
  planId,
  sections,
  videos,
  done,
  currentId,
}: {
  planId: string;
  sections: HubSection[];
  videos: Map<string, PlanDetail["sections"][number]["videos"][number]>;
  done: ReadonlySet<string>;
  currentId: string;
}) {
  return (
    <nav aria-labelledby="course-heading" className="grid gap-3 rounded-xl border bg-card p-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
      <h2 id="course-heading" className="text-lg font-semibold">
        Course
      </h2>
      <ol className="grid gap-2">
        {sidebar(sections, done, currentId).map((section) => (
          <li key={section.id}>
            <details open={section.open} className="group">
              <summary className="cursor-pointer rounded font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                {section.name}{" "}
                <span className="text-sm font-normal text-muted-foreground">
                  ({section.done} of {section.total} done)
                </span>
              </summary>
              <ol className="mt-2 grid gap-1">
                {section.videos.map((item) => {
                  const v = videos.get(item.id);
                  if (!v) return null;
                  const Icon = item.done ? CircleCheck : Circle;
                  return (
                    <li key={item.id}>
                      <Link
                        href={watchHref(planId, item.id)}
                        aria-current={item.current ? "page" : undefined}
                        className={`flex items-start gap-2 rounded-md p-2 text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 ${item.current ? "bg-muted font-semibold" : ""}`}
                      >
                        <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                        <span className="min-w-0 break-words">
                          {v.title}
                          <span className="sr-only">{item.done ? " (done)" : " (not done)"}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </details>
          </li>
        ))}
      </ol>
    </nav>
  );
}
