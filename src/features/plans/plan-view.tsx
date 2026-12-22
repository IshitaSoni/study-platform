import { NotesSection } from "@/features/notes/notes-section";
import type { QuizOverview } from "@/features/quizzes/quiz-data";
import { QuizPanel } from "@/features/quizzes/quiz-panel";
import type { PlanDetail } from "@/server/db/plans";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { watchHref } from "@/features/hub/playback";
import type { PlanStreak } from "@/features/streaks/streaks";
import { daysText } from "@/features/streaks/streak-stats";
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
import { PlanCompletion } from "./completion";
import { PlanActionsPanel, PlanActionsProvider } from "./plan-actions-panel";
import { completionText, doneOn, paceText, planDayText, welcomeBackText } from "./plan-day";
import { PlanHeader, ProgressBlock } from "./plan-header";
import { DayByDay, LockedTeaser, SectionList, VideoLine, toDayGoals, type VideoMap } from "./schedule-view";
import type { ActivePlanRef, StartGate } from "./start-gate";
import type { PlanStatus } from "./status";

/**
 * A plan's page. What it shows depends on the plan's status (see planAccess): an overview
 * for active and paused plans, a read-only summary for finished ones.
 * `otherActivePlan` is the student's active plan if it is not this one. Notes are on their
 * own page (/plans/[id]/notes), linked from every status.
 */
export function PlanView({
  detail,
  today,
  streak,
  nextPlanGate,
  otherActivePlan,
  quizzes,
}: {
  detail: PlanDetail;
  today: string;
  streak: PlanStreak | null;
  /** Null if the quiz data could not be read; the rest of the page still shows. */
  quizzes: QuizOverview | null;
  /** Whether a new plan could be started once this one is finished. */
  nextPlanGate: StartGate;
  otherActivePlan: ActivePlanRef | null;
}) {
  const status = detail.plan.status as PlanStatus;
  const access = planAccess(status);
  return access.view === "summary" ? (
    <PlanSummary detail={detail} nextPlanGate={nextPlanGate} quizzes={quizzes} />
  ) : (
    <PlanActionsProvider planId={detail.plan.id}>
      <PlanOverview
        detail={detail}
        access={access}
        ctx={scheduleContext(status, detail.changes, today)}
        streak={streak}
        nextPlanGate={nextPlanGate}
        otherActivePlan={otherActivePlan}
        quizzes={quizzes}
      />
    </PlanActionsProvider>
  );
}

function PlanOverview({
  detail,
  access,
  ctx,
  streak,
  nextPlanGate,
  otherActivePlan,
  quizzes,
}: {
  detail: PlanDetail;
  access: PlanAccess;
  ctx: ScheduleContext;
  streak: PlanStreak | null;
  nextPlanGate: StartGate;
  otherActivePlan: ActivePlanRef | null;
  quizzes: QuizOverview | null;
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
  const completedDay = doneOn(allVideos.map((v) => v.id), detail.completedOn);

  return (
    <div className="grid gap-8">
      <PlanHeader
        plan={plan}
        start={dates.start}
        end={dates.end}
        // A paused plan's end moves when it is resumed.
        endLabel={access.hub ? "Ends" : "Planned end"}
      />

      {access.hub && streak !== null && streak.awayDays > 0 && (
        <p role="status" className="rounded-xl border-2 border-dashed p-4 font-medium">
          {welcomeBackText(streak.awayDays, dates.end)} Your streak starts again from 0.
        </p>
      )}

      {completedDay ? (
        <PlanCompletion text={completionText(completedDay, dates.end)} finished={false} gate={nextPlanGate} />
      ) : (
        access.hub && (
          <div className="grid gap-1">
            <p className="text-lg font-semibold">{planDayText(dates.start, dates.end, ctx.today)}</p>
            <p>{paceText(todayGoal(goals, ctx, done, durations))}</p>
          </div>
        )
      )}

      <StreakLine planId={plan.id} current={streak?.current ?? 0} />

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

      <Quizzes planId={plan.id} quizzes={quizzes} done={done} active={access.hub} />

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

      {/* Notes have their own page; it and the download work in every status. */}
      <NotesSection planId={plan.id} count={detail.videosWithNotes.size} editable={access.hub} />
    </div>
  );
}

function StreakLine({ planId, current }: { planId: string; current: number }) {
  return (
    <p>
      <span className="font-medium">Streak: {daysText(current)}</span> ·{" "}
      <Link
        href={`/streaks?plan=${planId}`}
        className="rounded underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        Streak calendar
      </Link>
    </p>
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
function PlanSummary({
  detail,
  nextPlanGate,
  quizzes,
}: {
  detail: PlanDetail;
  nextPlanGate: StartGate;
  quizzes: QuizOverview | null;
}) {
  const { plan, sections, completedVideoIds: done } = detail;
  const goals = toDayGoals(detail);
  const dates = planDates(plan.start_date, plan.duration_days, goals);
  const finishedOn = detail.changes.at(-1)?.changedOn ?? dates.end;
  const stats = planSummary(
    sections.map((s) => ({ videoIds: s.videos.map((v) => v.id) })),
    done,
    detail.completedOn.values(),
  );
  const notesCount = detail.videosWithNotes.size;
  const completedDay = doneOn(sections.flatMap((s) => s.videos.map((v) => v.id)), detail.completedOn);

  return (
    <div className="grid gap-8">
      <PlanHeader plan={plan} start={dates.start} end={finishedOn} endLabel="Finished" />

      {completedDay && <PlanCompletion text={completionText(completedDay, dates.end)} finished gate={nextPlanGate} />}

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
        <p>
          <Link
            href={`/streaks?plan=${plan.id}`}
            className="rounded underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            Streak calendar
          </Link>
        </p>
      </section>

      <Quizzes planId={plan.id} quizzes={quizzes} done={done} active={false} />

      <NotesSection planId={plan.id} count={notesCount} editable={false} />

      <section aria-labelledby="sections-heading" className="grid gap-3">
        <h2 id="sections-heading" className="text-lg font-semibold">
          Sections
        </h2>
        <SectionList sections={sections} done={done} quizDay={new Map()} />
      </section>
    </div>
  );
}

function Quizzes({
  planId,
  quizzes,
  done,
  active,
}: {
  planId: string;
  quizzes: QuizOverview | null;
  done: ReadonlySet<string>;
  active: boolean;
}) {
  if (!quizzes) {
    return (
      <section id="quizzes" aria-labelledby="quizzes-heading" className="grid gap-2">
        <h2 id="quizzes-heading" className="text-lg font-semibold">
          Quizzes
        </h2>
        <p role="status">Quizzes could not be loaded. Please reload the page.</p>
      </section>
    );
  }
  return <QuizPanel planId={planId} overview={quizzes} done={done} active={active} />;
}
