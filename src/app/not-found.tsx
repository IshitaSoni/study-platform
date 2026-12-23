import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-10">
        <h1 className="text-2xl font-bold tracking-tight">Page not found</h1>
        <p>This page does not exist, or it belongs to another account.</p>
        <Link href="/dashboard" className={`${buttonVariants()} self-start`}>
          Go to your dashboard
        </Link>
      </main>
    </>
  );
}
