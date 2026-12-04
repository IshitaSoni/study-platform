import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { brand } from "@/config/brand";

export function SiteHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header className="border-b">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-3">
        <Link
          href="/"
          className="rounded text-lg font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {brand.name}
        </Link>
        <nav>{children}</nav>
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
