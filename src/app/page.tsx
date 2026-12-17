import { redirect } from "next/navigation";
import { Suspense } from "react";
import { HeaderLink, SiteHeader } from "@/components/site-header";
import { brand } from "@/config/brand";
import { landingPathFor } from "@/features/auth/landing-path";
import { Landing } from "@/features/auth/landing";
import { getVerifiedUser } from "@/server/db/auth";

// Signed-in students follow the landing rule (plan form if they have no plans, otherwise the
// dashboard); everyone else sees the landing page. The check runs first, so a signed-in
// student never sees the landing page flash. No AI or YouTube calls happen here.
async function Home() {
  const user = await getVerifiedUser();
  if (user) redirect(await landingPathFor(user.id));
  return <Landing />;
}

export default function HomePage() {
  return (
    <>
      <SiteHeader homeHref="/">
        <HeaderLink href="/login">Sign in</HeaderLink>
      </SiteHeader>
      <Suspense fallback={<p role="status" className="sr-only">Loading {brand.name}…</p>}>
        <Home />
      </Suspense>
    </>
  );
}
