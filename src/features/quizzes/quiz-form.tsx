"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { submitQuizAction, type SubmitQuizState } from "./actions";

/**
 * The quiz itself: one fieldset of radio buttons per question, all required. The answers go
 * to the server, which grades them; nothing here knows the right answers.
 */
export function QuizForm({
  planId,
  sectionId,
  quizId,
  questions,
}: {
  planId: string;
  sectionId: string;
  quizId: string;
  questions: { id: string; question: string; options: string[] }[];
}) {
  const [state, action, pending] = useActionState<SubmitQuizState, FormData>(submitQuizAction, { status: "idle" });
  return (
    <form action={action} className="grid gap-6">
      <input type="hidden" name="planId" value={planId} />
      <input type="hidden" name="sectionId" value={sectionId} />
      <input type="hidden" name="quizId" value={quizId} />
      <ol className="grid gap-6">
        {questions.map((q, n) => (
          <li key={q.id}>
            <fieldset className="grid min-w-0 gap-2 rounded-xl border p-4">
              <legend className="px-1 font-medium break-words">
                <span className="sr-only">Question {n + 1} of {questions.length}: </span>
                {q.question}
              </legend>
              {q.options.map((option, i) => (
                <label
                  key={i}
                  className="flex min-w-0 cursor-pointer items-start gap-3 rounded-lg border p-3 has-checked:border-primary has-checked:bg-muted has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
                >
                  <input type="radio" name={`answer:${q.id}`} value={i} required className="mt-1 size-4 shrink-0 accent-primary" />
                  <span className="min-w-0 break-words">{option}</span>
                </label>
              ))}
            </fieldset>
          </li>
        ))}
      </ol>
      {state.status === "error" && (
        <p role="alert" className="font-medium text-destructive">
          {state.message}
        </p>
      )}
      <Button type="submit" size="lg" disabled={pending} className="justify-self-start">
        {pending ? "Checking your answers…" : "Submit answers"}
      </Button>
    </form>
  );
}
