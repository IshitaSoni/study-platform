import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { HeaderLink, SiteHeader } from "@/components/site-header";
import { brand } from "@/config/brand";
import { ActivePlanNotice } from "@/features/plans/active-plan-notice";
import { AiPausedNotice } from "@/features/plans/ai-paused-notice";
import { PlanForm } from "@/features/plans/plan-form";
import { startGateFor } from "@/features/plans/start-gate-server";
import { getVerifiedUser } from "@/server/db/auth";
import { getTimezone } from "@/server/db/profiles";

export const metadata: Metadata = { title: `New plan · ${brand.name}` };

// Checks the user at request time; only a verified student sees the form.
// A student who already has an active plan is told so before spending any YouTube or AI calls.
async function NewPlan() {
  const user = await getVerifiedUser();
  if (!user) redirect("/login");
  const [gate, timezone] = await Promise.all([startGateFor(user.id), getTimezone(user.id)]);
  if (gate.allowed) {
    return (
      <>
        <AiPausedNotice />
        <PlanForm needsTimezone={timezone === "UTC"} />
      </>
    );
  }
  return (
    <>
      <ActivePlanNotice plan={gate.plan} message={gate.message} />
      <PlanForm blocked />
    </>
  );
}

export default function NewPlanPage() {
  return (
    <>
      <SiteHeader>
        <HeaderLink href="/dashboard">Dashboard</HeaderLink>
      </SiteHeader>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
        <h1 className="text-2xl font-bold tracking-tight">Create a plan</h1>
        <p className="text-muted-foreground">
          Tell us what you want to learn and how much time you have. We will suggest YouTube
          playlists that fit.
        </p>
        <Suspense fallback={<p role="status">Loading…</p>}>
          <NewPlan />
        </Suspense>
      </main>
    </>
  );
}
