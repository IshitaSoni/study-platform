"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { startQuizAction, type StartQuizState } from "./actions";

/**
 * "Take the quiz" / "Extra quiz". Opening a new quiz uses one of the week's quizzes, so the
 * student confirms first. The server checks everything again (allowance, plan, section).
 */
export function StartQuizButton({
  planId,
  sectionId,
  kind,
  label,
  confirmText,
  written,
  disabledReason,
}: {
  planId: string;
  sectionId: string;
  kind: "section" | "extra";
  label: string;
  confirmText: string;
  /** Whether the quiz already exists (opening is quick) or must be written first. */
  written: boolean;
  /** Set when the student cannot open a new quiz now; shown under the disabled button. */
  disabledReason?: string;
}) {
  const [state, action, pending] = useActionState<StartQuizState, FormData>(startQuizAction, { status: "idle" });
  const [confirming, setConfirming] = useState(false);
  const startRef = useRef<HTMLButtonElement>(null);
  const id = `${kind}-${sectionId}`;

  useEffect(() => {
    if (confirming) startRef.current?.focus();
  }, [confirming]);

  if (disabledReason) {
    return (
      <div className="grid gap-1">
        <Button type="button" variant={kind === "section" ? "default" : "outline"} disabled aria-describedby={`${id}-why`} className="justify-self-start">
          {label}
        </Button>
        <p id={`${id}-why`} className="text-sm text-muted-foreground">
          {disabledReason}
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-2">
      {!confirming ? (
        <Button
          type="button"
          variant={kind === "section" ? "default" : "outline"}
          className="justify-self-start"
          onClick={() => setConfirming(true)}
        >
          {label}
        </Button>
      ) : (
        <form action={action} role="group" aria-labelledby={`${id}-confirm`} className="grid gap-2 rounded-lg border-2 border-dashed p-3">
          <input type="hidden" name="planId" value={planId} />
          <input type="hidden" name="sectionId" value={sectionId} />
          <input type="hidden" name="kind" value={kind} />
          <p id={`${id}-confirm`} className="font-medium">
            {confirmText}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button ref={startRef} type="submit" disabled={pending}>
              Start quiz
            </Button>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
      {pending && (
        <p role="status" className="text-sm">
          {written ? "Opening your quiz…" : "Writing your quiz… this can take up to a minute."}
        </p>
      )}
      {state.status === "error" && !pending && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {state.message}
        </p>
      )}
    </div>
  );
}
