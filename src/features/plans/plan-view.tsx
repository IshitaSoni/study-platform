import { ExportNotesLink } from "@/features/notes/export-link";
import {
  FINISHED_NOTES_TEXT,
  PAUSED_NOTES_TEXT,
  ReadOnlyNotes,
  type ReadableNote,
} from "@/features/notes/read-only-notes";
import type { PlanDetail } from "@/server/db/plans";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { watchHref } from "@/features/hub/playback";
import { planAccess, resumeButtonLabel, visibleDays, type PlanAccess } from "./access";
import {
  continueVideoId,
  planDates,
  planProgress,
  planSummary,
  quizDays,
  scheduleContext,
  todayGoal,
  todayText,
  type ScheduleContext,
} from "./overview";
import { PlanActionsPanel, PlanActionsProvider } from "./plan-actions-panel";
import { PlanHeader, ProgressBlock } from "./plan-header";
import { DayByDay, LockedTeaser, SectionList, VideoLine, toDayGoals, type VideoMap } from "./schedule-view";
import type { ActivePlanRef } from "./start-gate";
import type { PlanStatus } from "./status";

/**
 * A plan's page. What it shows depends on the plan's status (see planAccess): an overview
 * for active and paused plans, a read-only summary for finished ones.
 * `otherActivePlan` is the student's active plan if it is not this one. `notes` are the
 * plan's notes, read-only; they are loaded for paused and finished plans (active plans
 * edit notes in the hub).
 */
export function PlanView({
  detail,
  today,
  timeZone,
  otherActivePlan,
  notes = [],
}: {
  detail: PlanDetail;
  today: string;
  timeZone: string;
  otherActivePlan: ActivePlanRef | null;
  notes?: ReadableNote[];
}) {
  const status = detail.plan.status as PlanStatus;
  const access = planAccess(status);
  return access.view === "summary" ? (
    <PlanSummary detail={detail} timeZone={timeZone} notes={notes} />
  ) : (
    <PlanActionsProvider planId={detail.plan.id}>
      <PlanOverview
        detail={detail}
        access={access}
        ctx={scheduleContext(status, detail.changes, today)}
        otherActivePlan={otherActivePlan}
        notes={notes}
      />
    </PlanActionsProvider>
  );
}

function PlanOverview({
  detail,
  access,
  ctx,
  otherActivePlan,
  notes,
}: {
  detail: PlanDetail;
  access: PlanAccess;
  ctx: ScheduleContext;
  otherActivePlan: ActivePlanRef | null;
  notes: ReadableNote[];
}) {
  const { plan, sections, completedVideoIds: done } = detail;
  const goals = toDayGoals(detail);
  const allVideos = sections.flatMap((s) => s.videos);
  const videos: VideoMap = new Map(allVideos.map((v) => [v.id, v]));
  const durations = new Map(allVideos.map((v) => [v.id, v.duration_seconds]));
  const progress = planProgress(allVideos.map((v) => v.id), done);
  const dates = planDates(plan.start_date, plan.duration_days, goals);
  const next = continueVideoId(goals, ctx, done, allVideos.map((v) => v.id));
  // Only the days this status may see are rendered; the rest never reach the browser.
  const days = visibleDays(access, goals);
  const sectionNames = new Map(sections.map((s) => [s.id, s.name]));

  return (
    <div className="grid gap-8">
      <PlanHeader
        plan={plan}
        start={dates.start}
        end={dates.end}
        // A paused plan's end moves when it is resumed.
        endLabel={access.hub ? "Ends" : "Planned end"}
      />

      <ProgressBlock {...progress} />

      {access.notice && (
        <p role="status" className="rounded-xl border-2 border-dashed p-4 font-medium">
          {access.notice}
        </p>
      )}

      {access.hub && (
        <TodaysGoal planId={plan.id} ctx={ctx} goals={goals} videos={videos} durations={durations} done={done} start={dates.start} />
      )}

      {access.continueButton && next && (
        <div className="grid gap-1">
          <Link
            href={watchHref(plan.id, next)}
            aria-describedby="continue-note"
            className={`${buttonVariants({ size: "lg" })} justify-self-start`}
          >
            Continue
          </Link>
          <p id="continue-note" className="text-sm text-muted-foreground">
            Next up: {videos.get(next)?.title}
          </p>
        </div>
      )}

      <PlanActionsPanel actions={access.actions} />

      <section aria-labelledby="sections-heading" className="grid gap-3">
        <h2 id="sections-heading" className="text-lg font-semibold">
          Sections
        </h2>
        <SectionList sections={sections} done={done} quizDay={quizDays(goals)} />
      </section>

      {access.schedule !== "none" && (
        <section aria-labelledby="days-heading" className="grid gap-3">
          <h2 id="days-heading" className="text-lg font-semibold">
            Day by day
          </h2>
          {access.schedule === "full" ? (
            <DayByDay planId={plan.id} goals={days} videos={videos} sectionNames={sectionNames} done={done} ctx={ctx} />
          ) : (
            <LockedTeaser
              goals={days}
              videos={videos}
              sectionNames={sectionNames}
              buttonLabel={resumeButtonLabel(otherActivePlan)}
            />
          )}
        </section>
      )}

      {/* Active plans write notes in the hub; a paused plan's notes are shown read-only here. Both can be exported. */}
      {access.hub ? (
        <section aria-labelledby="notes-heading" className="grid gap-2">
          <h2 id="notes-heading" className="text-lg font-semibold">
            Notes
          </h2>
          <p>Your notes are next to each video in the learning hub.</p>
          <ExportNotesLink planId={plan.id} />
        </section>
      ) : (
        <ReadOnlyNotes planId={plan.id} sections={sections} notes={notes} explanation={PAUSED_NOTES_TEXT} />
      )}
    </div>
  );
}

function TodaysGoal({
  planId,
  ctx,
  goals,
  videos,
  durations,
  done,
  start,
}: {
  planId: string;
  ctx: ScheduleContext;
  goals: ReturnType<typeof toDayGoals>;
  videos: VideoMap;
  durations: Map<string, number>;
  done: ReadonlySet<string>;
  start: string;
}) {
  const goal = todayGoal(goals, ctx, done, durations);
  const text = todayText(goal, ctx, start);

  return (
    <section aria-labelledby="today-heading" className="grid gap-3 rounded-xl border-2 border-primary bg-card p-4">
      <h2 id="today-heading" className="text-lg font-semibold">
        Today&apos;s goal
      </h2>
      <p>{text.summary}</p>
      {goal.items.length > 0 && (
        <ul className="divide-y">
          {goal.items.map((i, index) => {
            const video = videos.get(i.item.videoId);
            return video ? (
              <VideoLine key={index} href={watchHref(planId, i.item.videoId)} item={i.item} video={video} state={i.state} />
            ) : null;
          })}
        </ul>
      )}
      {goal.catchUp.length > 0 && (
        <div className="grid gap-1">
          <h3 className="font-medium">{text.catchUp}</h3>
          <ul className="divide-y">
            {goal.catchUp.map((i, index) => {
              const video = videos.get(i.item.videoId);
              return video ? (
                <VideoLine
                  key={index}
                  href={watchHref(planId, i.item.videoId)}
                  item={i.item}
                  video={video}
                  state={i.state}
                  date={i.date}
                />
              ) : null;
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

/** A finished plan: read-only, no hub and no actions. */
function PlanSummary({ detail, timeZone, notes }: { detail: PlanDetail; timeZone: string; notes: ReadableNote[] }) {
  const { plan, sections, completedVideoIds: done } = detail;
  const goals = toDayGoals(detail);
  const dates = planDates(plan.start_date, plan.duration_days, goals);
  const finishedOn = detail.changes.at(-1)?.changedOn ?? dates.end;
  const stats = planSummary(
    sections.map((s) => ({ videoIds: s.videos.map((v) => v.id) })),
    done,
    detail.completedAt,
    timeZone,
  );
  const notesCount = detail.videosWithNotes.size;

  return (
    <div className="grid gap-8">
      <PlanHeader plan={plan} start={dates.start} end={finishedOn} endLabel="Finished" />

      <ProgressBlock {...stats.progress} />

      <section aria-labelledby="summary-heading" className="grid gap-3">
        <h2 id="summary-heading" className="text-lg font-semibold">
          Summary
        </h2>
        <dl className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border bg-card p-4">
            <dt className="text-sm text-muted-foreground">Sections finished</dt>
            <dd className="text-2xl font-semibold">
              {stats.sectionsFinished} of {stats.sectionsTotal}
            </dd>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <dt className="text-sm text-muted-foreground">Days studied</dt>
            <dd className="text-2xl font-semibold">{stats.daysStudied}</dd>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <dt className="text-sm text-muted-foreground">Videos with notes</dt>
            <dd className="text-2xl font-semibold">{notesCount}</dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="quiz-heading" className="grid gap-2">
        <h2 id="quiz-heading" className="text-lg font-semibold">
          Quiz results
        </h2>
        <p className="text-muted-foreground">Quiz results will appear here once quizzes are available.</p>
      </section>

      <ReadOnlyNotes planId={plan.id} sections={sections} notes={notes} explanation={FINISHED_NOTES_TEXT} />

      <section aria-labelledby="sections-heading" className="grid gap-3">
        <h2 id="sections-heading" className="text-lg font-semibold">
          Sections
        </h2>
        <SectionList sections={sections} done={done} quizDay={new Map()} />
      </section>
    </div>
  );
}
