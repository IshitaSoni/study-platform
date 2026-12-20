import Link from "next/link";
import { TimezoneNote } from "@/features/auth/timezone-note";
import { PlanStatusBadge } from "@/features/plans/badges";
import { planDates, scheduleContext, todayGoal } from "@/features/plans/overview";
import { doneOn, paceText, planDayText } from "@/features/plans/plan-day";
import { toDayGoals } from "@/features/plans/schedule-view";
import type { PlanStatus } from "@/features/plans/status";
import type { DateString } from "@/lib/dates";
import type { PlanDetail } from "@/server/db/plans";
import { monthCells, monthRange, pickMonth, type Month } from "./calendar";
import { MonthGrid, MonthNav } from "./streak-calendar";
import type { LoadedStreaks } from "./streak-data";
import { StreakStats, daysText } from "./streak-stats";

/** One plan's streak calendar, read-only. `detail` is the chosen plan. */
export function StreaksView({
  streaks,
  detail,
  month: askedMonth,
  today,
  timeZone,
}: {
  streaks: LoadedStreaks;
  detail: PlanDetail;
  month: unknown;
  today: DateString;
  timeZone: string;
}) {
  const { plan } = detail;
  const streak = streaks.plans.get(plan.id) ?? { current: 0, best: 0, days: new Map(), awayDays: 0 };
  const goals = toDayGoals(detail);
  const dates = planDates(plan.start_date, plan.duration_days, goals);
  const videos = detail.sections.flatMap((s) => s.videos);
  const ended = plan.status === "completed" || doneOn(videos.map((v) => v.id), detail.completedOn) !== null;
  const running = plan.status === "active" && !ended;
  const upcomingTo = running ? dates.end : null;
  const range = monthRange(streak.days, today, upcomingTo);
  const month = pickMonth(askedMonth, range, today);
  const href = (to: Month) => `/streaks?plan=${plan.id}&month=${to}`;
  const goal = todayGoal(
    goals,
    scheduleContext(plan.status as PlanStatus, detail.changes, today),
    detail.completedVideoIds,
    new Map(videos.map((v) => [v.id, v.duration_seconds])),
  );

  return (
    <div className="grid gap-8">
      <section aria-labelledby="plan-heading" className="grid gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 id="plan-heading" className="min-w-0 text-lg font-semibold break-words">
            {plan.subject}
          </h2>
          <PlanStatusBadge status={plan.status as PlanStatus} />
        </div>
        {running && (
          <p>
            <span className="font-medium">{planDayText(dates.start, dates.end, today)}</span>
            <br />
            {paceText(goal)}
          </p>
        )}
        <StreakStats
          items={[
            { label: ended ? "Final streak" : "Current streak", value: daysText(streak.current) },
            { label: "Studied today", value: streak.days.get(today) === "studied" ? "Yes" : "No" },
            { label: "Best streak, all plans", value: daysText(streaks.bestStreak) },
            { label: "Days studied, all plans", value: daysText(streaks.totalDaysStudied) },
          ]}
        />
      </section>

      <section aria-labelledby="month-heading" className="grid gap-4">
        <MonthNav month={month} range={range} href={href} />
        <MonthGrid cells={monthCells(streak.days, month, today, upcomingTo)} />
        <TimezoneNote timeZone={timeZone} />
      </section>

      <section aria-labelledby="rules-heading" className="grid gap-2 rounded-xl border bg-card p-4">
        <h2 id="rules-heading" className="font-semibold">
          How streaks work
        </h2>
        <p>
          You get one rest day a week. If you miss a day it is marked as a rest day, once a week. You also get one extra
          forgiven day every 15 days. Pausing a plan breaks your streak, but moves your deadline.
        </p>
        <p>Catch-up days are a good day for your weekly rest.</p>
      </section>

      {streaks.list.length > 1 && (
        <nav aria-labelledby="plans-heading" className="grid gap-2">
          <h2 id="plans-heading" className="text-lg font-semibold">
            Choose a plan
          </h2>
          <ul className="grid gap-2">
            {streaks.list.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/streaks?plan=${p.id}`}
                  aria-current={p.id === plan.id ? "page" : undefined}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring aria-[current=page]:border-2 aria-[current=page]:border-primary"
                >
                  <span className="min-w-0 font-medium break-words">
                    {p.subject}
                    {p.id === plan.id && <span className="text-sm font-normal"> (shown above)</span>}
                  </span>
                  <PlanStatusBadge status={p.status as PlanStatus} />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
