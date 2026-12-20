import { PartyPopper } from "lucide-react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { FinishAndStartNextButton } from "./plan-actions-panel";
import type { StartGate } from "./start-gate";

/**
 * Shown once every video of a plan is done. "Start your next plan" opens the new-plan page;
 * a plan that is not finished yet is finished first, through the usual confirmation step.
 * `gate` is the start gate as it will be once this plan is finished.
 */
export function PlanCompletion({ text, finished, gate }: { text: string; finished: boolean; gate: StartGate }) {
  return (
    <section aria-labelledby="completion-heading" className="grid gap-3 rounded-xl border-2 border-primary bg-card p-4">
      <h2 id="completion-heading" className="flex items-center gap-2 text-lg font-semibold">
        <PartyPopper aria-hidden="true" className="size-5 shrink-0" />
        Plan complete
      </h2>
      <p>Every video in this plan is done. {text}</p>
      {!gate.allowed ? (
        <div className="grid justify-items-start gap-2">
          <Button type="button" size="lg" disabled aria-describedby="next-plan-reason">
            Start your next plan
          </Button>
          <p id="next-plan-reason" className="text-sm">
            {gate.message}
          </p>
        </div>
      ) : finished ? (
        <Link href="/plans/new" className={`${buttonVariants({ size: "lg" })} justify-self-start`}>
          Start your next plan
        </Link>
      ) : (
        <FinishAndStartNextButton />
      )}
    </section>
  );
}
