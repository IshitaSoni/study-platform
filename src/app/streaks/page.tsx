import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { HeaderLink, SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";
import { brand } from "@/config/brand";
import { studentTimeZone } from "@/features/plans/local-today";
import { loadStreaks } from "@/features/streaks/streak-data";
import { StreaksView } from "@/features/streaks/streaks-view";
import { toLocalDate } from "@/lib/dates";
import { getVerifiedUser } from "@/server/db/auth";
import { getPlanDetail } from "@/server/db/plans";

export const metadata: Metadata = { title: `Streak calendar · ${brand.name}` };

type Search = Promise<{ [key: string]: string | string[] | undefined }>;

// Read at request time with the student's own session (RLS applies). Opens on the active
// plan, else the newest one. A malformed or unknown plan and another student's plan all
// give the same 404.
async function Streaks({ searchParams }: { searchParams: Search }) {
  const user = await getVerifiedUser();
  if (!user) redirect("/login");
  const { plan: asked, month } = await searchParams;
  if (asked !== undefined && !z.uuid().safeParse(asked).success) notFound();

  const timeZone = await studentTimeZone(user.id);
  const today = toLocalDate(new Date(), timeZone);
  const streaks = await loadStreaks(user.id, today);
  const chosen =
    asked !== undefined
      ? streaks.list.find((p) => p.id === asked)
      : (streaks.list.find((p) => p.status === "active") ?? streaks.list[0]);
  if (!chosen && asked !== undefined) notFound();
  if (!chosen) {
    return (
      <div className="grid justify-items-start gap-4">
        <p>Your streak starts with your first study plan.</p>
        <Link href="/plans/new" className={buttonVariants({ size: "lg" })}>
          Create your first plan
        </Link>
      </div>
    );
  }

  const detail = await getPlanDetail(user.id, chosen.id);
  if (!detail) notFound();
  return <StreaksView streaks={streaks} detail={detail} month={month} today={today} timeZone={timeZone} />;
}

export default function StreaksPage({ searchParams }: { searchParams: Search }) {
  return (
    <>
      <SiteHeader>
        <HeaderLink href="/dashboard">Dashboard</HeaderLink>
      </SiteHeader>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
        <h1 className="text-2xl font-bold tracking-tight">Streak calendar</h1>
        <Suspense fallback={<p role="status">Loading your streak…</p>}>
          <Streaks searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}
