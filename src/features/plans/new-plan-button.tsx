import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import type { StartGate } from "./start-gate";

/**
 * The dashboard's "New plan" button. Always shown; when a limit applies (checkStartGate:
 * new plans in 30 days, saved plans, the active plan) it is disabled with the reason beside
 * it. The plan form and the save step check the same rules again on the server.
 */
export function NewPlanButton({ gate }: { gate: StartGate }) {
  if (gate.allowed) {
    return (
      <Link href="/plans/new" className={buttonVariants({ size: "lg" })}>
        New plan
      </Link>
    );
  }
  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <Button type="button" size="lg" disabled aria-describedby="new-plan-reason">
        New plan
      </Button>
      <p id="new-plan-reason" className="max-w-xs text-sm sm:text-right">
        {gate.message}
      </p>
    </div>
  );
}
