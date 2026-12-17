import { NextResponse, type NextRequest } from "next/server";
import { exportFileName, planNotesMarkdown } from "@/features/notes/markdown";
import { loadPlanNotes } from "@/features/notes/plan-notes";
import { formatLongDate } from "@/features/plans/format";
import { toLocalDate } from "@/lib/dates";
import { getVerifiedUser } from "@/server/db/auth";

// A plan's notes as one Markdown file, in every plan status. Built on the server with the
// student's own session, so RLS applies; a malformed id, a missing plan and another
// student's plan give the same 404. Note content is never logged.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getVerifiedUser();
  if (!user) return new NextResponse("Please sign in.", { status: 401, headers: { "Cache-Control": "private, no-store" } });
  const { id } = await params;
  const notes = await loadPlanNotes(user.id, id);
  if (!notes) return new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });

  const markdown = planNotesMarkdown({
    title: notes.plan.subject,
    exportedOn: formatLongDate(toLocalDate(new Date(), notes.timeZone)),
    groups: notes.groups,
  });
  return new NextResponse(markdown, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFileName(notes.plan.subject)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
