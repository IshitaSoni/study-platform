import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { HeaderLink, SiteHeader } from "@/components/site-header";
import { brand } from "@/config/brand";
import { localToday } from "@/features/plans/local-today";
import { PlanView } from "@/features/plans/plan-view";
import { getVerifiedUser } from "@/server/db/auth";
import { getPlanDetail } from "@/server/db/plans";

export const metadata: Metadata = { title: `Plan · ${brand.name}` };

type Params = Promise<{ id: string }>;

// Read at request time with the student's own session; another student's plan is not found.
async function Plan({ params }: { params: Params }) {
  const user = await getVerifiedUser();
  if (!user) redirect("/login");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [detail, today] = await Promise.all([getPlanDetail(user.id, id), localToday(user.id)]);
  if (!detail) notFound();
  return <PlanView detail={detail} today={today} />;
}

export default function PlanPage({ params }: { params: Params }) {
  return (
    <>
      <SiteHeader>
        <HeaderLink href="/dashboard">Dashboard</HeaderLink>
      </SiteHeader>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
        <Suspense fallback={<p role="status">Loading your plan…</p>}>
          <Plan params={params} />
        </Suspense>
      </main>
    </>
  );
}
