"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { suggestPlaylistsAction, type SuggestState } from "./actions";
import { LEVELS } from "./input";
import { SuggestionList } from "./suggestion-list";

const idle: SuggestState = { status: "idle" };

export function PlanForm() {
  const [state, formAction, pending] = useActionState(suggestPlaylistsAction, idle);
  // Controlled, so the values stay in the form after it is submitted.
  const [subject, setSubject] = useState("");
  const [durationDays, setDurationDays] = useState("30");
  const [dailyMinutes, setDailyMinutes] = useState("90");
  const [level, setLevel] = useState<string>("beginner");

  return (
    <div className="grid w-full gap-6">
      <form
        action={formAction}
        className="grid w-full gap-5 rounded-xl border bg-card p-5 text-left shadow-sm sm:p-6"
      >
        <div className="grid gap-2">
          <Label htmlFor="subject">Subject</Label>
          <Input
            id="subject"
            name="subject"
            placeholder="e.g. Machine Learning"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            maxLength={100}
            required
          />
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="durationDays">Duration (days)</Label>
            <Input
              id="durationDays"
              name="durationDays"
              type="number"
              inputMode="numeric"
              min={1}
              max={365}
              value={durationDays}
              onChange={(e) => setDurationDays(e.target.value)}
              required
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="dailyMinutes">Daily minutes</Label>
            <Input
              id="dailyMinutes"
              name="dailyMinutes"
              type="number"
              inputMode="numeric"
              min={10}
              max={600}
              step={5}
              value={dailyMinutes}
              onChange={(e) => setDailyMinutes(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="level">Level</Label>
          <select
            id="level"
            name="level"
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            className="h-9 w-full rounded-lg border border-input bg-transparent px-3 text-sm capitalize outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {LEVELS.map((value) => (
              <option key={value} value={value} className="capitalize">
                {value}
              </option>
            ))}
          </select>
        </div>

        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Finding playlists…" : "Suggest playlists"}
        </Button>

        <div aria-live="polite" className="min-h-5 text-sm">
          {pending && <p className="text-muted-foreground">Searching YouTube and ranking the results. This can take up to a minute.</p>}
          {!pending && state.status === "error" && (
            <p role="alert" className="text-destructive">
              {state.message}
            </p>
          )}
        </div>
      </form>

      {!pending && state.status === "ok" && <SuggestionList input={state.input} suggestions={state.suggestions} />}
    </div>
  );
}
