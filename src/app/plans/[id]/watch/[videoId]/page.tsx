import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { HeaderLink, SiteHeader } from "@/components/site-header";
import { brand } from "@/config/brand";
import { HubProvider } from "@/features/hub/hub-context";
import { HubView, hubSections } from "@/features/hub/hub-view";
import { hubEntry, studyOrder } from "@/features/hub/playback";
import { readNote } from "@/features/notes/content";
import { hubRedirect } from "@/features/plans/access";
import type { PlanStatus } from "@/features/plans/status";
import { getVerifiedUser } from "@/server/db/auth";
import { getNote } from "@/server/db/notes";
import { getPlanDetail } from "@/server/db/plans";

export const metadata: Metadata = { title: `Learning hub · ${brand.name}` };

type Params = Promise<{ id: string; videoId: string }>;

// Read at request time with the student's own session (RLS applies). Malformed ids, a
// missing plan, another student's plan and a video outside the plan all give the same 404.
// Paused and finished plans go back to the plan page.
async function Hub({ params }: { params: Params }) {
  const user = await getVerifiedUser();
  if (!user) redirect("/login");
  const { id, videoId } = await params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(videoId).success) notFound();
  const detail = await getPlanDetail(user.id, id);
  if (!detail) notFound();

  const entry = hubEntry(
    hubRedirect(detail.plan.status as PlanStatus, detail.plan.id),
    studyOrder(hubSections(detail)),
    videoId,
  );
  if (entry.kind === "redirect") redirect(entry.to);
  if (entry.kind === "not_found") notFound();
  const note = await getNote(user.id, detail.plan.id, videoId);
  return (
    <HubProvider>
      <HubView detail={detail} videoId={videoId} note={note ? readNote(note.content) : null} />
    </HubProvider>
  );
}

export default function HubPage({ params }: { params: Params }) {
  return (
    <>
      <SiteHeader>
        <HeaderLink href="/dashboard">Dashboard</HeaderLink>
      </SiteHeader>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 sm:py-10">
        <Suspense fallback={<p role="status">Loading the video…</p>}>
          <Hub params={params} />
        </Suspense>
      </main>
    </>
  );
}
