import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { brand } from "@/config/brand";
import { signOut } from "@/features/auth/actions";
import { TimezoneSync } from "@/features/auth/timezone-sync";
import { PlanGroups } from "@/features/plans/plan-list";
import { getVerifiedUser } from "@/server/db/auth";
import { listPlans } from "@/server/db/plans";
import { getTimezone } from "@/server/db/profiles";

export const metadata: Metadata = { title: `Dashboard · ${brand.name}` };

// Everything about the student renders at request time, behind Suspense.
async function Dashboard() {
  const user = await getVerifiedUser();
  if (!user) redirect("/login");
  const [plans, timezone] = await Promise.all([listPlans(user.id), getTimezone(user.id)]);

  return (
    <>
      {timezone === "UTC" && <TimezoneSync />}
      <div className="grid gap-1">
        <h1 className="text-2xl font-bold tracking-tight">Welcome</h1>
        <p className="break-all text-muted-foreground">Signed in as {user.email}</p>
      </div>
      {plans.length > 0 && !plans.some((p) => p.status === "active") && (
        <Link href="/plans/new" className={`${buttonVariants({ size: "lg" })} justify-self-start`}>
          Create a plan
        </Link>
      )}
      {plans.length > 0 ? (
        <PlanGroups plans={plans} />
      ) : (
        <div className="grid justify-items-center gap-3 rounded-xl border border-dashed p-8">
          <p>No plans yet</p>
          <Link href="/plans/new" className={buttonVariants({ size: "lg" })}>
            Create a plan
          </Link>
        </div>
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
