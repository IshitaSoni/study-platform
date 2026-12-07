import Link from "next/link";
import { Suspense } from "react";
import { HeaderLink, SiteHeader } from "@/components/site-header";
import { brand } from "@/config/brand";
import { buttonVariants } from "@/components/ui/button";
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

// Signed-in students go straight to the plan form; everyone else signs in first.
async function StartButton() {
  const user = await getVerifiedUser();
  return (
    <Link href={user ? "/plans/new" : "/login"} className={buttonVariants({ size: "lg" })}>
      {user ? "Create a plan" : "Get started"}
    </Link>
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
        <Suspense fallback={<span className="block h-9" aria-hidden />}>
          <StartButton />
        </Suspense>
      </main>
    </>
  );
}
