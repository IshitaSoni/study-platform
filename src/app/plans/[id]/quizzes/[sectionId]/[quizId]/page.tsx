import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { HeaderLink, SiteHeader } from "@/components/site-header";
import { brand } from "@/config/brand";
import { refusalMessage } from "@/features/quizzes/messages";
import { QuizPageView } from "@/features/quizzes/quiz-page-view";
import { getVerifiedUser } from "@/server/db/auth";
import { getPlanDetail } from "@/server/db/plans";
import { openedQuizIds, quizForStudent } from "@/server/db/quizzes";

export const metadata: Metadata = { title: `Quiz · ${brand.name}` };

type Params = Promise<{ id: string; sectionId: string; quizId: string }>;

// The student's own session (RLS applies): questions and options only, never the answers.
// Missing, malformed or another student's ids all give the same 404.
async function Quiz({ params }: { params: Params }) {
  const user = await getVerifiedUser();
  if (!user) redirect("/login");
  const { id, sectionId, quizId } = await params;
  if (![id, sectionId, quizId].every((v) => z.uuid().safeParse(v).success)) notFound();
  const [detail, quiz, opened] = await Promise.all([getPlanDetail(user.id, id), quizForStudent(quizId), openedQuizIds()]);
  const section = detail?.sections.find((s) => s.id === sectionId);
  if (!detail || !section || !quiz) notFound();

  const blocked =
    detail.plan.status !== "active"
      ? refusalMessage("not_active")
      : quiz.retired
        ? refusalMessage("replaced")
        : !opened.has(quiz.id)
          ? refusalMessage("not_opened")
          : null;
  return (
    <QuizPageView
      planId={detail.plan.id}
      subject={detail.plan.subject}
      sectionName={section.name}
      quiz={{ id: quiz.id, sectionId, variant: quiz.variant, questions: quiz.questions }}
      blocked={blocked}
    />
  );
}

export default function QuizPage({ params }: { params: Params }) {
  return (
    <>
      <SiteHeader>
        <HeaderLink href="/dashboard">Dashboard</HeaderLink>
      </SiteHeader>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6 sm:py-10">
        <Suspense fallback={<p role="status">Loading your quiz…</p>}>
          <Quiz params={params} />
        </Suspense>
      </main>
    </>
  );
}
