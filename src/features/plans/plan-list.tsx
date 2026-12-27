import Link from "next/link";
import { buttonVariants, wrappingButton } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Tables } from "@/server/db/types";
import type { ActiveCard } from "./active-card";
import { PlanStatusBadge } from "./badges";
import { formatLongDate } from "./format";
import type { PlanStatus } from "./status";

type PlanSummary = Pick<Tables<"plans">, "id" | "subject" | "level" | "status" | "start_date" | "duration_days">;

/*
 * Each card is one link to /plans/[id]: the title is the link, stretched over the card,
 * so the whole card is clickable but a screen reader hears just the title, then the badge.
 * Paused cards are dulled with a muted background and a dashed border, completed ones are
 * greyed; both keep full-strength text (no lowered opacity), so contrast stays above 4.5:1.
 * The status is always written in the badge, never shown by colour alone.
 */
const CARD: Record<"active" | "paused" | "completed", { card: string; meta: string }> = {
  active: { card: "border-2 border-primary bg-card", meta: "text-muted-foreground" },
  paused: { card: "border-2 border-dashed border-foreground/40 bg-muted", meta: "text-foreground" },
  completed: { card: "border bg-muted", meta: "text-foreground" },
};

function PlanCard({ plan, active }: { plan: PlanSummary; active?: ActiveCard | null }) {
  const status = plan.status as PlanStatus;
  const style = CARD[status === "active" || status === "paused" ? status : "completed"];
  return (
    <li id={`plan-${plan.id}`} className={cn("relative scroll-mt-6 rounded-xl p-4", style.card)}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 font-medium break-words">
          <Link
            href={`/plans/${plan.id}`}
            className="rounded underline-offset-4 outline-none after:absolute after:inset-0 after:rounded-xl hover:underline focus-visible:underline focus-visible:after:ring-3 focus-visible:after:ring-ring"
          >
            {plan.subject}
          </Link>
        </h3>
        <PlanStatusBadge status={status} />
      </div>
      <p className={cn("text-sm", style.meta)}>
        {/* Plans from a pasted link have no level. */}
        {plan.level && <span className="capitalize">{plan.level} · </span>}
        {plan.duration_days} days · from{" "}
        {formatLongDate(plan.start_date)}
      </p>
      {active && <ActiveCardBody card={active} />}
    </li>
  );
}

/**
 * The active plan's today's goal and its main button. The button sits above the card's
 * stretched title link (relative z-10), so both stay clickable and reachable with Tab.
 */
function ActiveCardBody({ card }: { card: ActiveCard }) {
  if (card.kind === "all_done") {
    return (
      <div className="relative z-10 mt-3 grid gap-2">
        <p>Every video in this plan is done. {card.message}</p>
        <Link href={card.href} className={`${buttonVariants({ size: "lg" })} justify-self-start`}>
          Plan complete: finish it
        </Link>
      </div>
    );
  }
  return (
    <div className="relative z-10 mt-3 grid gap-3">
      <div className="grid gap-1 text-sm">
        <p className="font-medium">{card.planDay}</p>
        <p>{card.pace}</p>
        <p>
          <span className="font-medium">Today: </span>
          {card.today.summary}
        </p>
      </div>
      <Link
        href={card.href}
        className={`${buttonVariants({ size: "lg" })} ${wrappingButton} justify-self-start`}
      >
        <span className="min-w-0 break-words">Continue: {card.title}</span>
      </Link>
    </div>
  );
}

/** The dashboard's plans: active first, then "Paused plans" and "Completed". */
export function PlanGroups({
  plans,
  activeCards = {},
}: {
  plans: PlanSummary[];
  /** Continue and today's goal for active plans, by plan id. */
  activeCards?: Record<string, ActiveCard | null>;
}) {
  const groups = [
    { title: "Active plan", plans: plans.filter((p) => p.status === "active") },
    { title: "Paused plans", plans: plans.filter((p) => p.status === "paused") },
    { title: "Completed", plans: plans.filter((p) => p.status === "completed" || p.status === "abandoned") },
  ];
  return (
    <>
      {groups
        .filter((group) => group.plans.length > 0)
        .map((group) => (
          <section key={group.title} className="grid gap-3">
            <h2 className="text-lg font-semibold">{group.title}</h2>
            <ul className="grid gap-3">
              {group.plans.map((plan) => (
                <PlanCard key={plan.id} plan={plan} active={activeCards[plan.id]} />
              ))}
            </ul>
          </section>
        ))}
    </>
  );
}
