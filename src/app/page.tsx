import { Suspense } from "react";
import { HeaderLink, SiteHeader } from "@/components/site-header";
import { brand } from "@/config/brand";
import { PlanForm } from "@/features/plans/plan-form";
import { getVerifiedUser } from "@/server/db/auth";

// Reads the session, so it streams in behind Suspense; the rest of the page is static.
async function AccountLink() {
  const user = await getVerifiedUser();
  return user ? (
    <HeaderLink href="/dashboard">Dashboard</HeaderLink>
  ) : (
    <HeaderLink href="/login">Sign in</HeaderLink>
  );
}

export default function Home() {
  return (
    <>
      <SiteHeader>
        <Suspense fallback={<span className="block h-9" aria-hidden />}>
          <AccountLink />
        </Suspense>
      </SiteHeader>
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center gap-8 px-4 py-10 text-center sm:py-16">
        <div className="grid gap-3">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{brand.name}</h1>
          <p className="text-lg text-muted-foreground">{brand.tagline}</p>
        </div>
        <div id="plan" className="w-full">
          <PlanForm />
        </div>
      </main>
    </>
  );
}
