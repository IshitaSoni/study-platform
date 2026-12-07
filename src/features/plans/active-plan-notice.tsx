import Link from "next/link";
import type { ActivePlanRef } from "./start-gate";

export const ACTIVE_PLAN_NOTICE_ID = "active-plan-notice";

/** Shown instead of a working form when the student already has an active plan. */
export function ActivePlanNotice({ plan, message }: { plan: ActivePlanRef | null; message: string }) {
  return (
    <div
      id={ACTIVE_PLAN_NOTICE_ID}
      role="status"
      className="grid gap-2 rounded-xl border bg-card p-4 text-left"
    >
      <p>{message}</p>
      {plan && (
        <p>
          <Link
            href={`/dashboard#plan-${plan.id}`}
            className="rounded font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            Go to {plan.subject}
          </Link>
        </p>
      )}
    </div>
  );
}
