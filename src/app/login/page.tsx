import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { brand } from "@/config/brand";
import { LoginForm } from "@/features/auth/login-form";
import { LINK_ERROR_MESSAGE } from "@/features/auth/messages";
import { getVerifiedUser } from "@/server/db/auth";

export const metadata: Metadata = { title: `Sign in · ${brand.name}` };

// Opts out of instant navigation: nothing below renders until the user is checked.
export const instant = false;

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  if (await getVerifiedUser()) redirect("/dashboard");
  const { error } = await searchParams;

  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 px-4 py-10 text-center">
        <h1 className="text-2xl font-bold tracking-tight">Sign in</h1>
        {/* Only a fixed message is shown; the query string is never rendered. */}
        <LoginForm initialError={error ? LINK_ERROR_MESSAGE : undefined} />
      </main>
    </>
  );
}
