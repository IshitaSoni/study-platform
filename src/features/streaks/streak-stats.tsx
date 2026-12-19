import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export const daysText = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** Streak numbers as a list of labelled tiles. */
export function StreakStats({ items }: { items: { label: string; value: string }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {items.map(({ label, value }) => (
        <div key={label} className="rounded-xl border bg-card p-3">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="text-xl font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The dashboard's streak summary. The current streak belongs to the active plan, if there is one. */
export function DashboardStreak({
  active,
  bestStreak,
  totalDaysStudied,
}: {
  active: { current: number; studiedToday: boolean } | null;
  bestStreak: number;
  totalDaysStudied: number;
}) {
  return (
    <section aria-labelledby="streak-heading" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="streak-heading" className="text-lg font-semibold">
          Your streak
        </h2>
        <Link href="/streaks" className={buttonVariants({ variant: "outline", size: "lg" })}>
          Open calendar
        </Link>
      </div>
      <StreakStats
        items={[
          ...(active
            ? [
                { label: "Current streak", value: daysText(active.current) },
                { label: "Studied today", value: active.studiedToday ? "Yes" : "No" },
              ]
            : []),
          { label: "Best streak", value: daysText(bestStreak) },
          { label: "Total days studied", value: daysText(totalDaysStudied) },
        ]}
      />
    </section>
  );
}
