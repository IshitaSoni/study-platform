"use client";

import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";

/**
 * Shown when a page fails. Never shows the error itself: in production Next.js sends the
 * browser only a short reference (digest), which matches the server log.
 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-10">
      <h1 className="text-2xl font-bold tracking-tight">Something went wrong</h1>
      <p>Sorry, this page could not be loaded. Your notes and progress are saved.</p>
      {error.digest && <p className="text-sm text-muted-foreground">Reference: {error.digest}</p>}
      <div className="flex flex-wrap gap-3">
        <Button type="button" onClick={() => reset()}>
          Try again
        </Button>
        <Link href="/dashboard" className={buttonVariants({ variant: "outline" })}>
          Go to your dashboard
        </Link>
      </div>
    </main>
  );
}
