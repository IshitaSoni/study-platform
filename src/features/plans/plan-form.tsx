"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const levels = ["Beginner", "Intermediate", "Advanced"] as const;

// Placeholder form: not connected to anything yet.
export function PlanForm() {
  const [submitted, setSubmitted] = useState(false);

  return (
    <form
      className="grid w-full gap-5 rounded-xl border bg-card p-5 text-left shadow-sm sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        setSubmitted(true);
      }}
    >
      <div className="grid gap-2">
        <Label htmlFor="subject">Subject</Label>
        <Input id="subject" name="subject" placeholder="e.g. Machine Learning" required />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="days">Duration (days)</Label>
          <Input id="days" name="days" type="number" inputMode="numeric" min={1} max={365} defaultValue={30} required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="minutes">Daily minutes</Label>
          <Input id="minutes" name="minutes" type="number" inputMode="numeric" min={10} max={600} step={5} defaultValue={90} required />
        </div>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="level">Level</Label>
        <select
          id="level"
          name="level"
          defaultValue="Beginner"
          className="h-9 w-full rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {levels.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </div>

      <Button type="submit" size="lg">
        Suggest playlists
      </Button>

      <p role="status" className="min-h-5 text-sm text-muted-foreground">
        {submitted ? "Plan generation is not built yet. Coming soon." : ""}
      </p>
    </form>
  );
}
