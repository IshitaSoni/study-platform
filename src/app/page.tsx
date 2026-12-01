import { brand } from "@/config/brand";
import { PlanForm } from "@/features/plans/plan-form";

export default function Home() {
  return (
    <>
      <header className="border-b">
        <div className="mx-auto flex max-w-3xl items-center px-4 py-4">
          <span className="text-lg font-semibold">{brand.name}</span>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center gap-8 px-4 py-10 text-center sm:py-16">
        <div className="grid gap-3">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{brand.name}</h1>
          <p className="text-lg text-muted-foreground">{brand.tagline}</p>
        </div>
        <PlanForm />
      </main>
    </>
  );
}
