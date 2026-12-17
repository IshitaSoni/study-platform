import { Download } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

/** Downloads all of a plan's notes as a Markdown file (any plan status). */
export function ExportNotesLink({ planId }: { planId: string }) {
  return (
    <a
      href={`/plans/${encodeURIComponent(planId)}/notes/export`}
      download
      className={`${buttonVariants({ variant: "outline" })} justify-self-start`}
    >
      <Download aria-hidden="true" />
      Download notes (Markdown)
    </a>
  );
}
