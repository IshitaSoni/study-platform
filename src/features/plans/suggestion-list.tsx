"use client";

import { formatDailyTime } from "./daily-time";
import { Button } from "@/components/ui/button";
import { formatDuration, playlistUrl } from "./format";
import type { PlanInput } from "./input";
import { searchesLeftText } from "./messages";
import type { Suggestion } from "./suggest";

/** Fewer results than this, or a best match under POOR_MATCH_SCORE, counts as a poor search. */
export const FEW_RESULTS = 3;
export const POOR_MATCH_SCORE = 50;

export function isPoorSearch(suggestions: Suggestion[]): boolean {
  return suggestions.length < FEW_RESULTS || Math.max(...suggestions.map((s) => s.score)) < POOR_MATCH_SCORE;
}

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
  searchesLeft,
  onChoose,
  onPasteLink,
}: {
  input: PlanInput;
  suggestions: Suggestion[];
  chosenId: string | null;
  busy: boolean;
  searchesLeft: number | null;
  onChoose: (playlistId: string) => void;
  /** Moves focus to the paste-a-link box. */
  onPasteLink: () => void;
}) {
  const left = searchesLeftText(searchesLeft);
  const pasteButton = (label: string) => (
    <Button type="button" variant="outline" onClick={onPasteLink}>
      {label}
    </Button>
  );

  if (suggestions.length === 0) {
    return (
      <div role="status" className="grid justify-items-center gap-3 rounded-xl border-2 border-dashed border-primary p-6 text-center">
        <p>We could not find a good playlist for “{input.subject}”. Try different words, or paste a playlist link.</p>
        {pasteButton("Paste a playlist link")}
        {left && <p className="text-sm">{left}</p>}
      </div>
    );
  }

  return (
    <section aria-labelledby="suggestions-heading" className="grid gap-3 text-left">
      {isPoorSearch(suggestions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-dashed border-primary p-4">
          <p className="font-medium">Can’t find it? Paste a playlist link</p>
          {pasteButton("Paste a link")}
        </div>
      )}
      <h2 id="suggestions-heading" className="text-lg font-semibold">
        Suggested playlists for {input.subject}
      </h2>
      <p className="text-sm text-muted-foreground">
        Ranked for {input.durationDays} days at {formatDailyTime(input.dailyMinutes)} a day. Summaries are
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
      <div className="flex flex-wrap items-center gap-3">
        <p>Not what you wanted? Try different words, or paste a playlist link.</p>
        {pasteButton("Paste a playlist link")}
      </div>
      {left && (
        <p role="status" className="text-sm font-medium">
          {left}
        </p>
      )}
    </section>
  );
}
