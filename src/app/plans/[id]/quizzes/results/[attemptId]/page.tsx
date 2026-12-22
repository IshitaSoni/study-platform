import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { HeaderLink, SiteHeader } from "@/components/site-header";
import { brand } from "@/config/brand";
import { ResultsView } from "@/features/quizzes/results-view";
import { getVerifiedUser } from "@/server/db/auth";
import { getPlanDetail } from "@/server/db/plans";
import { attemptReview } from "@/server/db/quizzes";

export const metadata: Metadata = { title: `Quiz results · ${brand.name}` };

type Params = Promise<{ id: string; attemptId: string }>;

// In every plan status: the student's own attempt only (quiz_attempt_review checks that).
async function Results({ params }: { params: Params }) {
  const user = await getVerifiedUser();
  if (!user) redirect("/login");
  const { id, attemptId } = await params;
  if (![id, attemptId].every((v) => z.uuid().safeParse(v).success)) notFound();
  const [detail, review] = await Promise.all([getPlanDetail(user.id, id), attemptReview(attemptId)]);
  if (!detail || !review || review.attempt.planId !== detail.plan.id) notFound();
  const section = detail.sections.find((s) => s.id === review.attempt.sectionId);
  const videoTitles = new Map(detail.sections.flatMap((s) => s.videos).map((v) => [v.id, v.title]));
  return (
    <ResultsView
      planId={detail.plan.id}
      subject={detail.plan.subject}
      sectionName={section?.name ?? "Quiz"}
      review={review}
      videoTitles={videoTitles}
      active={detail.plan.status === "active"}
    />
  );
}

export default function ResultsPage({ params }: { params: Params }) {
  return (
    <>
      <SiteHeader>
        <HeaderLink href="/dashboard">Dashboard</HeaderLink>
      </SiteHeader>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6 sm:py-10">
        <Suspense fallback={<p role="status">Loading your results…</p>}>
          <Results params={params} />
        </Suspense>
      </main>
    </>
  );
}
