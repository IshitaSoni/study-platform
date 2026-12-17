import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { readNote } from "@/features/notes/content";
import { exportFileName, planNotesMarkdown } from "@/features/notes/markdown";
import { formatLongDate } from "@/features/plans/format";
import { localToday } from "@/features/plans/local-today";
import { getVerifiedUser } from "@/server/db/auth";
import { listNotes } from "@/server/db/notes";
import { getPlanDetail } from "@/server/db/plans";

// A plan's notes as a Markdown file, in every plan status (notes are never locked for
// reading). Read with the student's own session, so RLS applies; another student's plan
// and a malformed id give the same 404. Note content is never logged.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getVerifiedUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new NextResponse("Not found", { status: 404 });

  const [detail, notes, today] = await Promise.all([getPlanDetail(user.id, id), listNotes(user.id, id), localToday(user.id)]);
  if (!detail) return new NextResponse("Not found", { status: 404 });

  const byVideo = new Map(notes.map((n) => [n.video_id, readNote(n.content)]));
  const markdown = planNotesMarkdown({
    subject: detail.plan.subject,
    exportedOn: formatLongDate(today),
    sections: detail.sections.map((s) => ({
      name: s.name,
      videos: s.videos.map((v) => ({ title: v.title, youtubeId: v.youtube_video_id, note: byVideo.get(v.id) ?? null })),
    })),
  });

  return new NextResponse(markdown, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFileName(detail.plan.subject)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
