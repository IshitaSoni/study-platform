import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { HeaderLink, SiteHeader } from "@/components/site-header";
import { brand } from "@/config/brand";
import { PlanForm } from "@/features/plans/plan-form";
import { getVerifiedUser } from "@/server/db/auth";

export const metadata: Metadata = { title: `New plan · ${brand.name}` };

// Checks the user at request time; only a verified student sees the form.
async function NewPlan() {
  if (!(await getVerifiedUser())) redirect("/login");
  return <PlanForm />;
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
