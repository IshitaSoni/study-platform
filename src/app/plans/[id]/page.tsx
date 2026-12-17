import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { HeaderLink, SiteHeader } from "@/components/site-header";
import { brand } from "@/config/brand";
import { studentTimeZone } from "@/features/plans/local-today";
import { readNote } from "@/features/notes/content";
import { PlanView } from "@/features/plans/plan-view";
import { getVerifiedUser } from "@/server/db/auth";
import { toLocalDate } from "@/lib/dates";
import { listNotes } from "@/server/db/notes";
import { getPlanDetail, listOtherPlans } from "@/server/db/plans";

export const metadata: Metadata = { title: `Plan · ${brand.name}` };

type Params = Promise<{ id: string }>;

// Read at request time with the student's own session (RLS applies). A malformed id, a missing
// plan and another student's plan all give the same 404.
async function Plan({ params }: { params: Params }) {
  const user = await getVerifiedUser();
  if (!user) redirect("/login");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [detail, timeZone, others] = await Promise.all([
    getPlanDetail(user.id, id),
    studentTimeZone(user.id),
    listOtherPlans(user.id, id),
  ]);
  if (!detail) notFound();
  // Paused and finished plans show their notes read-only on this page; active plans edit them in the hub.
  const notes =
    detail.plan.status === "active"
      ? []
      : (await listNotes(user.id, detail.plan.id)).flatMap((n) => {
          const doc = readNote(n.content);
          return doc ? [{ videoId: n.video_id, doc }] : [];
        });
  const otherActive = others.find((p) => p.status === "active");
  return (
    <PlanView
      detail={detail}
      today={toLocalDate(new Date(), timeZone)}
      timeZone={timeZone}
      otherActivePlan={otherActive ? { id: otherActive.id, subject: otherActive.subject } : null}
      notes={notes}
    />
  );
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
