import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { brand } from "@/config/brand";
import { signOut } from "@/features/auth/actions";
import { TimezoneSync } from "@/features/auth/timezone-sync";
import { PlanList } from "@/features/plans/plan-list";
import { getVerifiedUser } from "@/server/db/auth";
import { listPlans } from "@/server/db/plans";
import { getTimezone } from "@/server/db/profiles";

export const metadata: Metadata = { title: `Dashboard · ${brand.name}` };

// Opts out of instant navigation: nothing below renders until the user is checked.
export const instant = false;

export default async function DashboardPage() {
  const user = await getVerifiedUser();
  if (!user) redirect("/login");
  const [plans, timezone] = await Promise.all([listPlans(user.id), getTimezone(user.id)]);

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
        {timezone === "UTC" && <TimezoneSync />}
        <div className="grid gap-1">
          <h1 className="text-2xl font-bold tracking-tight">Welcome</h1>
          <p className="break-all text-muted-foreground">Signed in as {user.email}</p>
        </div>
        <h2 className="text-lg font-semibold">Your plans</h2>
        {plans.length > 0 ? (
          <PlanList plans={plans} />
        ) : (
          <div className="grid justify-items-center gap-3 rounded-xl border border-dashed p-8">
            <p>No plans yet</p>
            <Link href="/#plan" className={buttonVariants({ size: "lg" })}>
              Create a plan
            </Link>
          </div>
        )}
      </main>
    </>
  );
}
