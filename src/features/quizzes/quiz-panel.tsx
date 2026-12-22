import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { aiCapMessage } from "@/features/plans/messages";
import { AiCapError } from "@/server/ai/usage";
import type { QuizOverview, SectionQuizState } from "./quiz-data";
import {
  SECTION_VARIANT,
  allowanceText,
  bestAttempt,
  confirmText,
  limitReachedText,
  lockedText,
  quizHref,
  resultsHref,
  videosLeft,
} from "./rules";
import { StartQuizButton } from "./start-quiz-button";

const linkClass = "rounded underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/**
 * The plan page's quizzes: per section, locked until every video is done, then "Take the
 * quiz". Active plans only can open or retake; paused and finished plans show past results.
 */
export function QuizPanel({
  planId,
  overview,
  done,
  active,
}: {
  planId: string;
  overview: QuizOverview;
  done: ReadonlySet<string>;
  active: boolean;
}) {
  const { allowance, usage } = overview;
  const atLimit = allowance.remaining <= 0;
  const paused = usage?.aiPaused ? aiCapMessage(new AiCapError(usage.aiPaused === "month" ? "AI003" : "AI002")) : null;
  return (
    <section id="quizzes" aria-labelledby="quizzes-heading" className="grid scroll-mt-6 gap-3">
      <h2 id="quizzes-heading" className="text-lg font-semibold">
        Quizzes
      </h2>
      {active ? (
        <p className="font-medium">{allowanceText(allowance.remaining, allowance.limit)}</p>
      ) : (
        <p className="text-muted-foreground">Resume the plan to take quizzes. Your results stay here.</p>
      )}
      {active && paused && (
        <p role="status" className="rounded-xl border-2 border-dashed p-3">
          {paused}
        </p>
      )}
      <ol className="grid gap-2">
        {overview.sections.map((section) => (
          <SectionQuiz
            key={section.sectionId}
            planId={planId}
            section={section}
            left={videosLeft(section.videoIds, done)}
            active={active}
            limitReason={atLimit ? limitReachedText(allowance.limit, allowance.resetsOn) : undefined}
            aiPausedReason={paused ?? undefined}
            confirm={confirmText(allowance.limit)}
          />
        ))}
      </ol>
      <p className="text-sm text-muted-foreground">
        Quizzes are written by AI from the videos’ titles and descriptions. You can report a question on the results page.
      </p>
    </section>
  );
}

function SectionQuiz({
  planId,
  section,
  left,
  active,
  limitReason,
  aiPausedReason,
  confirm,
}: {
  planId: string;
  section: SectionQuizState;
  left: number;
  active: boolean;
  limitReason?: string;
  aiPausedReason?: string;
  confirm: string;
}) {
  const best = bestAttempt(section.attempts);
  const latest = section.attempts[0];
  const sectionOpened = section.opened.find((q) => q.variant === SECTION_VARIANT);
  const extras = section.opened.filter((q) => q.variant !== SECTION_VARIANT);
  // A quiz that is not written yet also needs AI; one that exists only needs the allowance.
  const sectionReason = limitReason ?? (section.sectionQuizId ? undefined : aiPausedReason);
  const extraReason = limitReason ?? aiPausedReason;

  return (
    <li className="grid gap-2 rounded-lg border p-3">
      <p className="font-medium break-words">{section.name}</p>
      {best && (
        <p className="text-sm">
          {best.text} ·{" "}
          <Link href={resultsHref(planId, latest.id)} className={linkClass}>
            See results<span className="sr-only">: {section.name}</span>
          </Link>
        </p>
      )}
      {active &&
        (left > 0 ? (
          <p className="text-sm text-muted-foreground">{lockedText(left)}</p>
        ) : (
          <div className="flex flex-wrap items-start gap-3">
            {sectionOpened ? (
              <Link href={quizHref(planId, section.sectionId, sectionOpened.id)} className={buttonVariants()}>
                {best ? "Retake" : "Take the quiz"}
                <span className="sr-only">: {section.name}</span>
              </Link>
            ) : (
              <StartQuizButton
                planId={planId}
                sectionId={section.sectionId}
                kind="section"
                label="Take the quiz"
                confirmText={confirm}
                written={section.sectionQuizId !== null}
                disabledReason={sectionReason}
              />
            )}
            {extras.map((q) => (
              <Link key={q.id} href={quizHref(planId, section.sectionId, q.id)} className={buttonVariants({ variant: "outline" })}>
                Retake extra quiz {q.variant}
              </Link>
            ))}
            {sectionOpened && (
              <StartQuizButton
                planId={planId}
                sectionId={section.sectionId}
                kind="extra"
                label="Extra quiz"
                confirmText={confirm}
                written={false}
                disabledReason={extraReason}
              />
            )}
          </div>
        ))}
      {!active && !best && <p className="text-sm text-muted-foreground">No quiz taken.</p>}
    </li>
  );
}
