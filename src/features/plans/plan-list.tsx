import Link from "next/link";
import type { Tables } from "@/server/db/types";

type PlanSummary = Pick<
  Tables<"plans">,
  "id" | "subject" | "level" | "status" | "start_date" | "duration_days"
>;

function PlanList({ plans }: { plans: PlanSummary[] }) {
  return (
    <ul className="grid gap-3">
      {plans.map((plan) => (
        <li key={plan.id} id={`plan-${plan.id}`} className="scroll-mt-6 rounded-xl border bg-card p-4">
          <Link
            href={`/plans/${plan.id}`}
            className="rounded font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {plan.subject}
          </Link>
          <p className="text-sm text-muted-foreground">
            <span className="capitalize">{plan.level}</span> · {plan.duration_days} days from{" "}
            {plan.start_date}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** The dashboard's plans: active first, then "Paused plans" and "Completed". */
export function PlanGroups({ plans }: { plans: PlanSummary[] }) {
  const groups = [
    { title: "Active plan", plans: plans.filter((p) => p.status === "active") },
    { title: "Paused plans", plans: plans.filter((p) => p.status === "paused") },
    { title: "Completed", plans: plans.filter((p) => p.status === "completed") },
  ];
  return (
    <>
      {groups
        .filter((group) => group.plans.length > 0)
        .map((group) => (
          <section key={group.title} className="grid gap-3">
            <h2 className="text-lg font-semibold">{group.title}</h2>
            <PlanList plans={group.plans} />
          </section>
        ))}
    </>
  );
}
