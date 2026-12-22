"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { reportQuestionAction, type ReportState } from "./actions";

/** "Report this question": an optional reason, sent once per question. */
export function ReportButton({ questionId, alreadyReported }: { questionId: string; alreadyReported: boolean }) {
  const [state, action, pending] = useActionState<ReportState, FormData>(reportQuestionAction, { status: "idle" });
  const [open, setOpen] = useState(false);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (open) reasonRef.current?.focus();
  }, [open]);

  if (alreadyReported || state.status === "saved") {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Thanks, you reported this question. We’ll check it.
      </p>
    );
  }
  if (!open) {
    return (
      <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setOpen(true)}>
        Report this question
      </Button>
    );
  }
  const reasonId = `reason-${questionId}`;
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="questionId" value={questionId} />
      <label htmlFor={reasonId} className="text-sm font-medium">
        What is wrong with it? (optional)
      </label>
      <textarea
        ref={reasonRef}
        id={reasonId}
        name="reason"
        maxLength={500}
        rows={2}
        className="min-w-0 rounded-lg border bg-background p-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          Send report
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      {state.status === "error" && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {state.message}
        </p>
      )}
    </form>
  );
}
