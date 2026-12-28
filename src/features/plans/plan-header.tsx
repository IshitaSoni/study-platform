import type { PlanDetail } from "@/server/db/plans";
import { PlanStatusBadge } from "./badges";
import { formatDailyTime } from "./daily-time";
import { formatLongDate, playlistUrl } from "./format";
import type { PlanStatus } from "./status";

const linkClass =
  "rounded underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/** Title, status, playlist link and dates. `endLabel` is "Ends" or "Finished". */
export function PlanHeader({
  plan,
  start,
  end,
  endLabel,
}: {
  plan: PlanDetail["plan"];
  start: string;
  end: string;
  endLabel: string;
}) {
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-2xl font-bold tracking-tight break-words">{plan.subject}</h1>
        <PlanStatusBadge status={plan.status as PlanStatus} />
      </div>
      {plan.playlists && (
        <p>
          <a href={playlistUrl(plan.playlists.youtube_playlist_id)} target="_blank" rel="noopener noreferrer" className={linkClass}>
            {plan.playlists.title}
            <span className="sr-only"> (opens on YouTube in a new tab)</span>
          </a>
        </p>
      )}
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm sm:grid-cols-[auto_1fr_auto_1fr]">
        {/* Plans from a pasted link have no level. */}
        {plan.level && (
          <>
            <dt className="text-muted-foreground">Level</dt>
            <dd className="capitalize">{plan.level}</dd>
          </>
        )}
        <dt className="text-muted-foreground">Daily time</dt>
        <dd>{formatDailyTime(plan.daily_minutes)}</dd>
        <dt className="text-muted-foreground">Started</dt>
        <dd>{formatLongDate(start)}</dd>
        <dt className="text-muted-foreground">{endLabel}</dt>
        <dd>{formatLongDate(end)}</dd>
      </dl>
    </div>
  );
}

export function ProgressBlock({ done, total, percent }: { done: number; total: number; percent: number }) {
  return (
    <section aria-labelledby="progress-heading" className="grid gap-2">
      <h2 id="progress-heading" className="text-lg font-semibold">
        Progress
      </h2>
      <p>
        {done} of {total} videos done ({percent}%)
      </p>
      <progress
        className="h-2 w-full accent-primary"
        max={Math.max(1, total)}
        value={done}
        aria-label={`${done} of ${total} videos done, ${percent}%`}
      />
    </section>
  );
}
