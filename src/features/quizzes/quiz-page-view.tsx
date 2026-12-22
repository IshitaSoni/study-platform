import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { QuizForm } from "./quiz-form";

const linkClass = "rounded underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

export function AiLabel() {
  return (
    <p className="justify-self-start rounded-full border px-2 py-0.5 text-xs font-medium">
      AI-generated <span className="text-muted-foreground">· may contain mistakes</span>
    </p>
  );
}

/** A quiz the student can take, or the reason they cannot. */
export function QuizPageView({
  planId,
  subject,
  sectionName,
  quiz,
  blocked,
}: {
  planId: string;
  subject: string;
  sectionName: string;
  quiz: { id: string; sectionId: string; variant: number; questions: { id: string; question: string; options: string[] }[] };
  /** Why the quiz cannot be taken now, if it cannot. */
  blocked: string | null;
}) {
  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <Link href={`/plans/${planId}#quizzes`} className={`${linkClass} justify-self-start text-sm break-words`}>
          Back to plan: {subject}
        </Link>
        <h1 className="text-2xl font-bold tracking-tight break-words">
          {quiz.variant === 0 ? "Section quiz" : `Extra quiz ${quiz.variant}`}: {sectionName}
        </h1>
        <AiLabel />
      </div>
      {blocked ? (
        <div className="grid gap-3">
          <p role="status" className="rounded-xl border-2 border-dashed p-4 font-medium">
            {blocked}
          </p>
          <Link href={`/plans/${planId}#quizzes`} className={`${buttonVariants()} justify-self-start`}>
            Back to plan
          </Link>
        </div>
      ) : (
        <>
          <p>Choose one answer for each question, then submit. You can retake this quiz as often as you like.</p>
          <QuizForm planId={planId} sectionId={quiz.sectionId} quizId={quiz.id} questions={quiz.questions} />
        </>
      )}
    </div>
  );
}
