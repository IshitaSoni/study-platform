import { CalendarCheck, Flame, ListChecks, NotebookPen } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { brand } from "@/config/brand";

const STEPS = [
  {
    title: "Tell us what you want to learn",
    text: "Enter a subject, how many days you have, how much time a day, and your level.",
  },
  {
    title: "Pick a playlist",
    text: "Choose one of the suggested YouTube playlists. We split it into sections and a day-by-day plan that fits your time.",
  },
  {
    title: "Study a little every day",
    text: "Watch today's videos, keep notes beside them, and check what you learned at the end of each section.",
  },
];

const FEATURES = [
  { icon: CalendarCheck, title: "Daily goals", text: "Know exactly which videos to watch today, with catch-up days built in." },
  { icon: NotebookPen, title: "Notes beside the video", text: "Write notes while you watch, next to the video." },
  { icon: Flame, title: "Streaks", text: "See the days you studied and keep your streak going." },
  { icon: ListChecks, title: "Quizzes", text: "Short quizzes on the sections you finish, linked back to the video." },
];

/** The landing page for signed-out visitors. Static: no session, AI or YouTube calls. */
export function Landing() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-12 px-4 py-10 sm:py-16">
      <section aria-labelledby="hero-heading" className="grid justify-items-center gap-5 text-center">
        <p className="font-semibold">{brand.name}</p>
        <h1 id="hero-heading" className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">
          {brand.tagline}
        </h1>
        <p className="max-w-xl text-lg text-muted-foreground">
          Choose what you want to learn and how much time you have. We turn a good YouTube playlist into daily
          goals and help you keep going until you finish.
        </p>
        <Link href="/login" className={buttonVariants({ size: "lg" })}>
          Create your plan
        </Link>
        <p className="text-sm text-muted-foreground">Free to start: one active plan, with a quiz at the end of each section. Sign in with Google or an email link.</p>
      </section>

      <section aria-labelledby="how-heading" className="grid gap-4">
        <h2 id="how-heading" className="text-2xl font-semibold tracking-tight">
          How it works
        </h2>
        <ol className="grid gap-3 sm:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className="grid content-start gap-2 rounded-xl border bg-card p-4">
              <span
                aria-hidden="true"
                className="grid size-8 place-items-center rounded-full bg-primary font-semibold text-primary-foreground"
              >
                {index + 1}
              </span>
              <h3 className="font-semibold">
                <span className="sr-only">Step {index + 1}: </span>
                {step.title}
              </h3>
              <p className="text-sm">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="get-heading" className="grid gap-4">
        <h2 id="get-heading" className="text-2xl font-semibold tracking-tight">
          What you get
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-3 rounded-xl border bg-card p-4">
              <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
              <div className="grid gap-1">
                <h3 className="font-semibold">{title}</h3>
                <p className="text-sm">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

    </main>
  );
}
