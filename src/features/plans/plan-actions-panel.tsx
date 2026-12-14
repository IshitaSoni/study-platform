"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { PlanAction } from "./status";
import { changePlanStatus, previewPlanStatus, type StatusPreview } from "./status-actions";

const LABELS: Record<PlanAction, string> = {
  pause: "Pause",
  resume: "Resume",
  finish: "Finish",
};

/** Pause / Resume / Mark as finished, each with a confirmation step that the server writes. */
export function PlanActionsPanel({ planId, actions }: { planId: string; actions: PlanAction[] }) {
  const router = useRouter();
  const [preview, setPreview] = useState<Extract<StatusPreview, { status: "ok" }> | null>(null);
  const [error, setError] = useState("");
  const [loading, startLoading] = useTransition();
  const [saving, startSaving] = useTransition();
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Move focus to the confirmation step when it opens, for keyboard and screen reader users.
  useEffect(() => {
    if (preview) headingRef.current?.focus();
  }, [preview]);

  function open(action: PlanAction) {
    setError("");
    startLoading(async () => {
      const result = await previewPlanStatus({ planId, action });
      if (result.status === "ok") setPreview(result);
      else setError(result.message);
    });
  }

  function confirm() {
    if (!preview) return;
    const action = preview.action;
    setError("");
    startSaving(async () => {
      const result = await changePlanStatus({ planId, action });
      if (result.status === "ok") {
        setPreview(null);
        router.refresh();
      } else {
        setError(result.message);
      }
    });
  }

  if (actions.length === 0) return null;

  return (
    <div className="grid gap-3">
      {!preview && (
        <div className="flex flex-wrap gap-3">
          {actions.map((action) => (
            <Button
              key={action}
              type="button"
              variant={action === "resume" ? "default" : "outline"}
              size="lg"
              disabled={loading}
              onClick={() => open(action)}
            >
              {LABELS[action]}
            </Button>
          ))}
        </div>
      )}

      {preview && (
        <section
          aria-labelledby="confirm-heading"
          className={
            preview.action === "finish"
              ? "grid gap-3 rounded-xl border-2 border-destructive bg-card p-4"
              : "grid gap-3 rounded-xl border bg-card p-4"
          }
        >
          <h2
            id="confirm-heading"
            ref={headingRef}
            tabIndex={-1}
            className="font-semibold outline-none"
          >
            {preview.title}
          </h2>
          <ul className="grid list-disc gap-1 pl-5 text-sm">
            {preview.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              size="lg"
              disabled={saving}
              onClick={confirm}
            >
              {saving ? "Saving…" : preview.confirmLabel}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={saving}
              onClick={() => setPreview(null)}
            >
              Cancel
            </Button>
          </div>
        </section>
      )}

      <div aria-live="polite" className="text-sm">
        {loading && <p className="text-muted-foreground">Checking…</p>}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
