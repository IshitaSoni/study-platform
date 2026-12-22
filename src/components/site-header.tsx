import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { brand } from "@/config/brand";

/**
 * The logo links to the dashboard (signed-in pages). Pages for signed-out visitors (the
 * landing page and sign-in) pass homeHref="/", since the dashboard would only send them
 * to sign-in.
 */
export function SiteHeader({ children, homeHref = "/dashboard" }: { children?: React.ReactNode; homeHref?: string }) {
  return (
    <header className="border-b">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-3">
        <Link
          href={homeHref}
          className="min-w-0 rounded text-lg font-semibold break-words outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {brand.name}
        </Link>
        <nav className="shrink-0">{children}</nav>
      </div>
    </header>
  );
}

export function HeaderLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={buttonVariants({ variant: "outline", size: "lg" })}>
      {children}
    </Link>
  );
}
