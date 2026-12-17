import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { brand } from "@/config/brand";
import { landingPathFor } from "@/features/auth/landing-path";
import { LoginForm } from "@/features/auth/login-form";
import { LINK_ERROR_MESSAGE } from "@/features/auth/messages";
import { getVerifiedUser } from "@/server/db/auth";

export const metadata: Metadata = { title: `Sign in · ${brand.name}` };

type SearchParams = Promise<{ error?: string | string[] }>;

// Checks the user at request time; the form appears only for signed-out visitors.
async function SignIn({ searchParams }: { searchParams: SearchParams }) {
  const user = await getVerifiedUser();
  if (user) redirect(await landingPathFor(user.id));
  const { error } = await searchParams;

  // Only a fixed message is shown; the query string is never rendered.
  return <LoginForm initialError={error ? LINK_ERROR_MESSAGE : undefined} />;
}

export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <SiteHeader homeHref="/" />
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 px-4 py-10 text-center">
        <h1 className="text-2xl font-bold tracking-tight">Sign in</h1>
        <Suspense fallback={<p role="status">Loading sign-in…</p>}>
          <SignIn searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}
