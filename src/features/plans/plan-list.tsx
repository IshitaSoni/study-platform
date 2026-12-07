import type { Tables } from "@/server/db/types";

type PlanSummary = Pick<
  Tables<"plans">,
  "id" | "subject" | "level" | "status" | "start_date" | "duration_days"
>;

export function PlanList({ plans }: { plans: PlanSummary[] }) {
  return (
    <ul className="grid gap-3">
      {plans.map((plan) => (
        <li key={plan.id} id={`plan-${plan.id}`} className="scroll-mt-6 rounded-xl border bg-card p-4">
          <p className="font-medium">{plan.subject}</p>
          <p className="text-sm text-muted-foreground">
            {plan.level} · {plan.duration_days} days from {plan.start_date} · {plan.status}
          </p>
        </li>
      ))}
    </ul>
  );
}
