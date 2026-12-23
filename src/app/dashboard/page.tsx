import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { brand } from "@/config/brand";
import { signOut } from "@/features/auth/actions";
import { TimezoneSync } from "@/features/auth/timezone-sync";
import { AiPausedNotice } from "@/features/plans/ai-paused-notice";
import { activeCardFor } from "@/features/plans/dashboard-data";
import { studentTimeZone } from "@/features/plans/local-today";
import { NewPlanButton } from "@/features/plans/new-plan-button";
import { PlanGroups } from "@/features/plans/plan-list";
import { startGateFor } from "@/features/plans/start-gate-server";
import { loadStreaks } from "@/features/streaks/streak-data";
import { DashboardStreak } from "@/features/streaks/streak-stats";
import { toLocalDate } from "@/lib/dates";
import { getVerifiedUser } from "@/server/db/auth";
import { listPlans } from "@/server/db/plans";
import { getTimezone } from "@/server/db/profiles";

export const metadata: Metadata = { title: `Dashboard · ${brand.name}` };

// Everything about the student renders at request time, behind Suspense.
async function Dashboard() {
  const user = await getVerifiedUser();
  if (!user) redirect("/login");
  const [plans, timezone, zone, gate] = await Promise.all([
    listPlans(user.id),
    getTimezone(user.id),
    studentTimeZone(user.id),
    startGateFor(user.id),
  ]);
  const today = toLocalDate(new Date(), zone);
  const active = plans.filter((p) => p.status === "active");
  const [streaks, cardList] = await Promise.all([
    loadStreaks(user.id, today),
    Promise.all(active.map(async (p) => [p.id, await activeCardFor(user.id, p.id, today)] as const)),
  ]);
  const cards = Object.fromEntries(cardList);
  const streak = active[0] && streaks.plans.get(active[0].id);

  return (
    <>
      {timezone === "UTC" && <TimezoneSync />}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid min-w-0 gap-1">
          <h1 className="text-2xl font-bold tracking-tight">{plans.length > 0 ? "Your plans" : "Welcome"}</h1>
          <p className="break-all text-muted-foreground">Signed in as {user.email}</p>
        </div>
        <NewPlanButton gate={gate} />
      </div>
      <AiPausedNotice />
      {plans.length > 0 ? (
        <>
          <DashboardStreak
            active={streak ? { current: streak.current, studiedToday: streak.days.get(today) === "studied" } : null}
            bestStreak={streaks.bestStreak}
            totalDaysStudied={streaks.totalDaysStudied}
          />
          <PlanGroups plans={plans} activeCards={cards} />
        </>
      ) : (
        <section
          aria-labelledby="empty-heading"
          className="grid justify-items-center gap-4 rounded-xl border-2 border-dashed p-8 text-center"
        >
          <h2 id="empty-heading" className="text-xl font-semibold">
            Start your first study plan
          </h2>
          <p className="max-w-md">
            Tell us what you want to learn and how much time you have. We will suggest YouTube playlists and turn
            the one you pick into daily goals.
          </p>
          {gate.allowed ? (
            <Link href="/plans/new" className={buttonVariants({ size: "lg" })}>
              Create your first plan
            </Link>
          ) : (
            <p className="font-medium">{gate.message}</p>
          )}
        </section>
      )}
    </>
  );
}

export default function DashboardPage() {
  return (
    <>
      <SiteHeader>
        <form action={signOut}>
          <Button type="submit" variant="outline" size="lg">
            Sign out
          </Button>
        </form>
      </SiteHeader>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
        <Suspense fallback={<p role="status">Loading your dashboard…</p>}>
          <Dashboard />
        </Suspense>
      </main>
    </>
  );
}
