import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { HeaderLink, SiteHeader } from "@/components/site-header";
import { brand } from "@/config/brand";
import { studentTimeZone } from "@/features/plans/local-today";
import { PlanView } from "@/features/plans/plan-view";
import { loadQuizOverview } from "@/features/quizzes/quiz-data";
import { startGateFor } from "@/features/plans/start-gate-server";
import { loadStreaks } from "@/features/streaks/streak-data";
import { getVerifiedUser } from "@/server/db/auth";
import { toLocalDate } from "@/lib/dates";
import { getPlanDetail, listOtherPlans } from "@/server/db/plans";

export const metadata: Metadata = { title: `Plan · ${brand.name}` };

// Writing a quiz (a server action on this page) can take a while: Vercel Hobby allows at most
// 300 seconds, and the quiz code stops itself at 240 (QUIZ_DEADLINE_MS).
export const maxDuration = 300;

type Params = Promise<{ id: string }>;

// Read at request time with the student's own session (RLS applies). A malformed id, a missing
// plan and another student's plan all give the same 404.
async function Plan({ params }: { params: Params }) {
  const user = await getVerifiedUser();
  if (!user) redirect("/login");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [detail, timeZone, others, nextPlanGate] = await Promise.all([
    getPlanDetail(user.id, id),
    studentTimeZone(user.id),
    listOtherPlans(user.id, id),
    startGateFor(user.id, id),
  ]);
  if (!detail) notFound();
  const today = toLocalDate(new Date(), timeZone);
  const [streaks, quizzes] = await Promise.all([
    loadStreaks(user.id, today),
    loadQuizOverview(detail, detail.plan.status === "active").catch(() => null),
  ]);
  const streak = streaks.plans.get(id) ?? null;
  const otherActive = others.find((p) => p.status === "active");
  return (
    <PlanView
      detail={detail}
      today={today}
      streak={streak}
      nextPlanGate={nextPlanGate}
      otherActivePlan={otherActive ? { id: otherActive.id, subject: otherActive.subject } : null}
      quizzes={quizzes}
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
