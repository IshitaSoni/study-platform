"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { PlanAction } from "./status";
import { changePlanStatus, previewPlanStatus, type StatusPreview } from "./status-actions";

const LABELS: Record<PlanAction, string> = {
  pause: "Pause",
  resume: "Resume",
  finish: "Finish",
};

interface PlanActionsState {
  preview: Extract<StatusPreview, { status: "ok" }> | null;
  error: string;
  loading: boolean;
  saving: boolean;
  /** `thenNextPlan`: go to the new-plan page once the action is confirmed. */
  open: (action: PlanAction, thenNextPlan?: boolean) => void;
  confirm: () => void;
  cancel: () => void;
}

const PlanActionsContext = createContext<PlanActionsState | null>(null);

function usePlanActions() {
  const state = useContext(PlanActionsContext);
  if (!state) throw new Error("PlanActionsProvider is missing.");
  return state;
}

/**
 * Pause / Resume / Finish for one plan, shared by the action buttons and the button over a
 * paused plan's locked teaser, so both open the same confirmation step. The server writes
 * the confirmation text and checks everything again on confirm.
 */
export function PlanActionsProvider({ planId, children }: { planId: string; children: ReactNode }) {
  const router = useRouter();
  const [preview, setPreview] = useState<PlanActionsState["preview"]>(null);
  const [nextPlan, setNextPlan] = useState(false);
  const [error, setError] = useState("");
  const [loading, startLoading] = useTransition();
  const [saving, startSaving] = useTransition();

  const state: PlanActionsState = {
    preview,
    error,
    loading,
    saving,
    open(action, thenNextPlan = false) {
      setError("");
      setNextPlan(thenNextPlan);
      startLoading(async () => {
        const result = await previewPlanStatus({ planId, action });
        if (result.status === "ok") setPreview(result);
        else setError(result.message);
      });
    },
    confirm() {
      if (!preview) return;
      const action = preview.action;
      setError("");
      startSaving(async () => {
        const result = await changePlanStatus({ planId, action });
        if (result.status === "ok") {
          setPreview(null);
          if (nextPlan) router.push("/plans/new");
          else router.refresh();
        } else {
          setError(result.message);
        }
      });
    },
    cancel() {
      setPreview(null);
    },
  };

  return <PlanActionsContext.Provider value={state}>{children}</PlanActionsContext.Provider>;
}

/** The status buttons, or the confirmation step once one is pressed. */
export function PlanActionsPanel({ actions }: { actions: PlanAction[] }) {
  const { preview, error, loading, saving, open, confirm, cancel } = usePlanActions();
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Move focus to the confirmation step when it opens, for keyboard and screen reader users.
  useEffect(() => {
    if (preview) headingRef.current?.focus();
  }, [preview]);

  if (actions.length === 0) return null;

  return (
    <div className="grid scroll-mt-6 gap-3" id="plan-actions">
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
          <h2 id="confirm-heading" ref={headingRef} tabIndex={-1} className="font-semibold outline-none">
            {preview.title}
          </h2>
          <ul className="grid list-disc gap-1 pl-5 text-sm">
            {preview.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-3">
            <Button type="button" size="lg" disabled={saving} onClick={confirm}>
              {saving ? "Saving…" : preview.confirmLabel}
            </Button>
            <Button type="button" variant="outline" size="lg" disabled={saving} onClick={cancel}>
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

/** On a complete plan: opens the Finish confirmation, then goes on to the new-plan page. */
export function FinishAndStartNextButton() {
  const { preview, loading, open } = usePlanActions();
  return (
    <Button
      type="button"
      size="lg"
      disabled={loading || preview !== null}
      onClick={() => open("finish", true)}
      className="justify-self-start"
    >
      Start your next plan
    </Button>
  );
}

/** The button over a paused plan's locked teaser: opens the Resume confirmation. */
export function ResumeOverlayButton({ label }: { label: string }) {
  const { preview, loading, open } = usePlanActions();
  if (preview) return null;
  return (
    <Button
      type="button"
      size="lg"
      disabled={loading}
      onClick={() => open("resume")}
      className="shadow-md focus-visible:ring-4"
    >
      {label}
    </Button>
  );
}
