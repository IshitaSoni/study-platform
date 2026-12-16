"use client";

import { Button } from "@/components/ui/button";
import { formatDuration, playlistUrl } from "./format";
import type { PlanInput } from "./input";
import type { Suggestion } from "./suggest";

const LEVEL_FIT_TEXT = {
  good: "Matches your level",
  too_basic: "May be too basic for you",
  too_advanced: "May be too advanced for you",
} as const;

export function SuggestionList({
  input,
  suggestions,
  chosenId,
  busy,
  onChoose,
}: {
  input: PlanInput;
  suggestions: Suggestion[];
  chosenId: string | null;
  busy: boolean;
  onChoose: (playlistId: string) => void;
}) {
  if (suggestions.length === 0) {
    return (
      <p role="status" className="rounded-xl border border-dashed p-6 text-center">
        We could not find a good playlist for “{input.subject}”. Try a different or broader subject.
      </p>
    );
  }

  return (
    <section aria-labelledby="suggestions-heading" className="grid gap-3 text-left">
      <h2 id="suggestions-heading" className="text-lg font-semibold">
        Suggested playlists for {input.subject}
      </h2>
      <p className="text-sm text-muted-foreground">
        Ranked for {input.durationDays} days at {input.dailyMinutes} minutes a day. Summaries are
        written by AI and can be wrong, so open a playlist on YouTube before you choose.
      </p>
      <ol className="grid gap-3">
        {suggestions.map((s) => (
          <li key={s.playlistId} className="grid gap-2 rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <a
                href={playlistUrl(s.playlistId)}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {s.title}
                <span className="sr-only"> (opens on YouTube in a new tab)</span>
              </a>
              <span className="text-sm text-muted-foreground">Match {Math.round(s.score)}/100</span>
            </div>
            <p className="text-sm text-muted-foreground">
              {s.channelTitle} · {s.videoCount} videos · {formatDuration(s.totalSec)}
            </p>
            {s.reason && <p className="text-sm">{s.reason}</p>}
            <p className="flex flex-wrap gap-x-4 text-sm">
              <span>{LEVEL_FIT_TEXT[s.levelFit]}</span>
              <span>
                {s.fitsTime ? "Fits your time" : "Longer than your time: we will show your options"}
              </span>
            </p>
            <div>
              <Button
                type="button"
                variant={chosenId === s.playlistId ? "default" : "outline"}
                size="lg"
                disabled={busy}
                aria-pressed={chosenId === s.playlistId}
                onClick={() => onChoose(s.playlistId)}
              >
                {chosenId === s.playlistId ? "Chosen" : "Choose this playlist"}
                <span className="sr-only">: {s.title}</span>
              </Button>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
