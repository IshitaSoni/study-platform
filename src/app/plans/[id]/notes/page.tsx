import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { HeaderLink, SiteHeader } from "@/components/site-header";
import { brand } from "@/config/brand";
import { NotesPageView } from "@/features/notes/notes-page-view";
import { loadPlanNotes } from "@/features/notes/plan-notes";
import { getVerifiedUser } from "@/server/db/auth";

export const metadata: Metadata = { title: `Notes · ${brand.name}` };

type Params = Promise<{ id: string }>;

// Read-only, in every plan status, with the student's own session (RLS applies). A malformed
// id, a missing plan and another student's plan all give the same 404.
async function Notes({ params }: { params: Params }) {
  const user = await getVerifiedUser();
  if (!user) redirect("/login");
  const { id } = await params;
  const notes = await loadPlanNotes(user.id, id);
  if (!notes) notFound();
  return <NotesPageView plan={notes.plan} groups={notes.groups} timeZone={notes.timeZone} />;
}

export default function NotesPage({ params }: { params: Params }) {
  return (
    <>
      <SiteHeader>
        <HeaderLink href="/dashboard">Dashboard</HeaderLink>
      </SiteHeader>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6 sm:py-10">
        <Suspense fallback={<p role="status">Loading your notes…</p>}>
          <Notes params={params} />
        </Suspense>
      </main>
    </>
  );
}
