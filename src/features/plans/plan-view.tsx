import type { PlanDetail } from "@/server/db/plans";
import { formatDuration, formatTimestamp, playlistUrl } from "./format";
import { PlanActionsPanel } from "./plan-actions-panel";
import { availableActions, type PlanStatus } from "./status";
import { pausedSince } from "./timeline";

const UPCOMING_DAYS = 7;

function dateLabel(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

const videoUrl = (youtubeId: string) => `https://www.youtube.com/watch?v=${encodeURIComponent(youtubeId)}`;

const STATUS_TEXT: Record<PlanStatus, string> = {
  active: "Active",
  paused: "Paused",
  completed: "Completed",
  abandoned: "Stopped",
};

type Goal = PlanDetail["dayGoals"][number];
type Video = PlanDetail["sections"][number]["videos"][number];

function DayList({ goals, videos, sectionNames, done }: {
  goals: Goal[];
  videos: Map<string, Video>;
  sectionNames: Map<string, string>;
  done: Set<string>;
}) {
  return (
    <ol className="grid gap-2">
      {goals.map((goal) => (
        <li key={goal.id} className="rounded-lg border p-3">
          <p className="font-medium">{dateLabel(goal.goal_date)}</p>
          {goal.is_buffer_day ? (
            <p className="text-sm text-muted-foreground">Catch-up and revision day. No new videos.</p>
          ) : (
            <ul className="grid gap-1 text-sm">
              {goal.day_goal_videos.map((item) => {
                const video = videos.get(item.video_id);
                if (!video) return null;
                const part = item.start_seconds !== null && item.end_seconds !== null;
                return (
                  <li key={item.position}>
                    {done.has(item.video_id) && <span aria-hidden="true">✓ </span>}
                    {video.title}
                    <span className="text-muted-foreground">
                      {" "}
                      ({part
                        ? `${formatTimestamp(item.start_seconds!)} to ${formatTimestamp(item.end_seconds!)}`
                        : formatDuration(video.duration_seconds)}
                      {done.has(item.video_id) && ", done"})
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {goal.quiz_section_id && sectionNames.has(goal.quiz_section_id) && (
            <p className="mt-1 text-sm">Quiz: {sectionNames.get(goal.quiz_section_id)}</p>
          )}
        </li>
      ))}
    </ol>
  );
}

/** One plan: status, actions, progress, sections and schedule. Readable in every status. */
export function PlanView({ detail, today }: { detail: PlanDetail; today: string }) {
  const { plan, sections, dayGoals, completedVideoIds, videosWithNotes, changes } = detail;
  const status = plan.status as PlanStatus;
  const allVideos = sections.flatMap((s) => s.videos);
  const doneCount = allVideos.filter((v) => completedVideoIds.has(v.id)).length;
  const videos = new Map(allVideos.map((v) => [v.id, v]));
  const sectionNames = new Map(sections.map((s) => [s.id, s.name]));
  const upcoming = dayGoals.filter((g) => g.goal_date >= today).slice(0, UPCOMING_DAYS);
  const since = pausedSince(changes);
  const finishedOn = status === "completed" ? changes.at(-1)?.changedOn : undefined;

  return (
    <div className="grid gap-6">
      <div className="grid gap-1">
        <p className="text-sm font-medium text-muted-foreground">{STATUS_TEXT[status]}</p>
        <h1 className="text-2xl font-bold tracking-tight">{plan.subject}</h1>
        {plan.playlists && (
          <p>
            <a
              href={playlistUrl(plan.playlists.youtube_playlist_id)}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {plan.playlists.title}
              <span className="sr-only"> (opens on YouTube in a new tab)</span>
            </a>
          </p>
        )}
        <p className="text-sm text-muted-foreground">
          <span className="capitalize">{plan.level}</span> · {plan.duration_days} days at{" "}
          {plan.daily_minutes} minutes a day, from {dateLabel(plan.start_date)}
        </p>
      </div>

      {status === "paused" && since && (
        <p role="status" className="rounded-xl border bg-card p-4">
          Paused since {dateLabel(since)}. Your schedule is on hold, and paused days are never
          counted as missed. Resume to rebuild the rest from that day.
        </p>
      )}
      {finishedOn && (
        <p role="status" className="rounded-xl border bg-card p-4">
          Finished on {dateLabel(finishedOn)}. Your notes and progress stay here.
        </p>
      )}

      <PlanActionsPanel planId={plan.id} actions={availableActions(status)} />

      <div className="grid gap-2">
        <h2 className="text-lg font-semibold">Progress</h2>
        <p>
          {doneCount} of {allVideos.length} videos done
        </p>
        <progress
          className="h-2 w-full accent-primary"
          max={Math.max(1, allVideos.length)}
          value={doneCount}
          aria-label={`${doneCount} of ${allVideos.length} videos done`}
        />
      </div>

      {status === "active" && (
        <div className="grid gap-2">
          <h2 className="text-lg font-semibold">Coming up</h2>
          {upcoming.length > 0 ? (
            <DayList goals={upcoming} videos={videos} sectionNames={sectionNames} done={completedVideoIds} />
          ) : (
            <p className="text-muted-foreground">No more scheduled days.</p>
          )}
        </div>
      )}

      <div className="grid gap-2">
        <h2 className="text-lg font-semibold">Sections</h2>
        <ol className="grid gap-3">
          {sections.map((section) => {
            const sectionDone = section.videos.filter((v) => completedVideoIds.has(v.id)).length;
            return (
              <li key={section.id} className="grid gap-2 rounded-xl border bg-card p-4">
                <p className="font-medium">
                  {section.name}{" "}
                  <span className="text-sm font-normal text-muted-foreground">
                    ({sectionDone} of {section.videos.length} done)
                  </span>
                </p>
                <ul className="grid gap-1 text-sm">
                  {section.videos.map((video) => (
                    <li key={video.id}>
                      {completedVideoIds.has(video.id) && <span aria-hidden="true">✓ </span>}
                      <a
                        href={videoUrl(video.youtube_video_id)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        {video.title}
                        <span className="sr-only"> (opens on YouTube in a new tab)</span>
                      </a>
                      <span className="text-muted-foreground">
                        {" "}
                        ({formatDuration(video.duration_seconds)}
                        {completedVideoIds.has(video.id) && ", done"}
                        {videosWithNotes.has(video.id) && ", has notes"})
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ol>
      </div>

      {dayGoals.length > 0 && (
        <details className="grid gap-2">
          <summary className="cursor-pointer rounded font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            Full schedule ({dayGoals.length} days)
          </summary>
          <div className="mt-2">
            <DayList goals={dayGoals} videos={videos} sectionNames={sectionNames} done={completedVideoIds} />
          </div>
        </details>
      )}
    </div>
  );
}
