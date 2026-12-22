import { Check, X } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { watchAtHref } from "@/features/hub/playback";
import { formatTimestamp } from "@/features/plans/format";
import type { AttemptReview } from "@/server/db/quizzes";
import { AiLabel } from "./quiz-page-view";
import { ReportButton } from "./report-button";
import { passed, quizHref } from "./rules";

const linkClass = "rounded underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/** An attempt's score, every question with the student's and the right answer, and why. */
export function ResultsView({
  planId,
  subject,
  sectionName,
  review,
  videoTitles,
  active,
}: {
  planId: string;
  subject: string;
  sectionName: string;
  review: AttemptReview;
  videoTitles: Map<string, string>;
  /** Only an active plan links into the hub and offers a retake. */
  active: boolean;
}) {
  const { attempt, questions } = review;
  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <Link href={`/plans/${planId}#quizzes`} className={`${linkClass} justify-self-start text-sm break-words`}>
          Back to plan: {subject}
        </Link>
        <h1 className="text-2xl font-bold tracking-tight break-words">Results: {sectionName}</h1>
        <AiLabel />
      </div>

      <p role="status" className="rounded-xl border-2 border-primary p-4 text-lg font-semibold">
        You got {attempt.score} of {attempt.total}
        {passed(attempt.score, attempt.total) ? ". Well done!" : ". Have another look at the parts below, then try again."}
      </p>

      <ol className="grid gap-4">
        {questions.map((q, n) => {
          const right = q.chosen === q.correct;
          const title = videoTitles.get(q.sourceVideoId);
          return (
            <li key={q.id} className="grid min-w-0 gap-3 rounded-xl border p-4">
              <h2 className="font-medium break-words">
                <span className="text-muted-foreground">Question {n + 1}. </span>
                {q.question}
              </h2>
              <p className="flex items-center gap-2 text-sm font-medium">
                {right ? <Check aria-hidden="true" className="size-4" /> : <X aria-hidden="true" className="size-4" />}
                {right ? "Correct" : "Not quite"}
              </p>
              <ul className="grid gap-2">
                {q.options.map((option, i) => {
                  const isCorrect = i === q.correct;
                  const isChosen = i === q.chosen;
                  return (
                    <li
                      key={i}
                      className={`grid min-w-0 gap-1 rounded-lg border p-3 ${isCorrect ? "border-2 border-primary" : ""}`}
                    >
                      <span className="break-words">{option}</span>
                      {(isChosen || isCorrect) && (
                        <span className="flex flex-wrap gap-x-3 text-sm font-medium">
                          {isChosen && (
                            <span className="inline-flex items-center gap-1">
                              {isCorrect ? <Check aria-hidden="true" className="size-4" /> : <X aria-hidden="true" className="size-4" />}
                              Your answer
                            </span>
                          )}
                          {isCorrect && (
                            <span className="inline-flex items-center gap-1">
                              <Check aria-hidden="true" className="size-4" />
                              Correct answer
                            </span>
                          )}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
              <p className="break-words">
                <span className="font-medium">Why: </span>
                {q.explanation}
              </p>
              {title &&
                (active ? (
                  <Link href={watchAtHref(planId, q.sourceVideoId, q.timestampSeconds)} className={`${linkClass} justify-self-start text-sm break-words`}>
                    Watch this part: {title} at {formatTimestamp(q.timestampSeconds)}
                  </Link>
                ) : (
                  <p className="text-sm text-muted-foreground break-words">
                    From: {title} at {formatTimestamp(q.timestampSeconds)}
                  </p>
                ))}
              <ReportButton questionId={q.id} alreadyReported={review.reported.has(q.id)} />
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap gap-3">
        {active && attempt.sectionId && (
          <Link href={quizHref(planId, attempt.sectionId, attempt.quizId)} className={buttonVariants()}>
            Retake
          </Link>
        )}
        <Link href={`/plans/${planId}#quizzes`} className={buttonVariants({ variant: "outline" })}>
          Back to plan
        </Link>
      </div>
    </div>
  );
}
