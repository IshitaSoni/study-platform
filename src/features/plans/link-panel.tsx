"use client";

import { useActionState, useState, type Ref } from "react";
import { Button, wrappingButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ActivePlanNotice } from "./active-plan-notice";
import { formatDuration, playlistUrl } from "./format";
import { MAX_SUBJECT_LENGTH } from "./input";
import { skippedText, type LinkSummary } from "./link";
import { checkPlaylistLinkAction, type LinkCheckState } from "./link-actions";

export const LINK_PANEL_ID = "paste-playlist-link";
export const LINK_INPUT_ID = "playlist-link";

const idle: LinkCheckState = { status: "idle" };

/**
 * "Have a playlist already? Paste its link". The server reads only the playlist id from the
 * link and checks it with YouTube; the student then confirms and continues to the usual
 * preview with the duration, daily minutes and level from the form above.
 */
export function LinkPanel({
  inputRef,
  highlight,
  blocked,
  settings,
  busy,
  onUse,
}: {
  inputRef: Ref<HTMLInputElement>;
  /** Draws attention to the panel: few or poor search results, or no searches left. */
  highlight: boolean;
  blocked: boolean;
  /** The plan settings from the form above, shown so the student knows what will be used. */
  settings: { durationDays: string; dailyMinutes: string; level: string };
  busy: boolean;
  onUse: (summary: LinkSummary, subject: string) => void;
}) {
  const [state, action, pending] = useActionState(checkPlaylistLinkAction, idle);

  return (
    <section
      id={LINK_PANEL_ID}
      aria-labelledby="link-heading"
      className={`grid scroll-mt-6 gap-4 rounded-xl border bg-card p-5 text-left sm:p-6 ${highlight ? "border-2 border-primary" : ""}`}
    >
      <form action={action} className="grid gap-2">
        <h2 id="link-heading" className="text-base font-semibold">
          <Label htmlFor={LINK_INPUT_ID} className="text-base font-semibold">
            Have a playlist already? Paste its link
          </Label>
        </h2>
        <p id="link-help" className="text-sm text-muted-foreground">
          A YouTube playlist address, for example youtube.com/playlist?list=… Mixes, Liked videos and Watch later can’t be used.
        </p>
        <div className="flex flex-wrap gap-2">
          <Input
            ref={inputRef}
            id={LINK_INPUT_ID}
            name="link"
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            maxLength={500}
            required
            aria-describedby="link-help"
            placeholder="https://www.youtube.com/playlist?list=…"
            className="min-w-0 flex-1 basis-60"
          />
          <Button type="submit" size="lg" disabled={pending || blocked}>
            {pending ? "Checking…" : "Check playlist"}
          </Button>
        </div>
        <div aria-live="polite" className="text-sm">
          {pending && <p className="text-muted-foreground">Checking the playlist on YouTube…</p>}
          {!pending && state.status === "error" && state.activePlan !== undefined && (
            <ActivePlanNotice plan={state.activePlan} message={state.message} />
          )}
          {!pending && state.status === "error" && state.activePlan === undefined && (
            <p role="alert" className="text-destructive">
              {state.message}
            </p>
          )}
        </div>
      </form>

      {!pending && state.status === "ok" && (
        // Keyed by the result, so each checked playlist starts with its own suggested subject.
        <LinkSummaryCard
          key={`${state.summary.playlistId}:${state.checkedAt}`}
          summary={state.summary}
          linksLeft={state.linksLeft}
          settings={settings}
          disabled={busy || blocked}
          onUse={onUse}
        />
      )}
    </section>
  );
}

function LinkSummaryCard({
  summary,
  linksLeft,
  settings,
  disabled,
  onUse,
}: {
  summary: LinkSummary;
  linksLeft: number | null;
  settings: { durationDays: string; dailyMinutes: string; level: string };
  disabled: boolean;
  onUse: (summary: LinkSummary, subject: string) => void;
}) {
  const [subject, setSubject] = useState(summary.subject);
  const skipped = skippedText(summary.skipped);
  return (
    <div className="grid gap-3 rounded-lg border p-4" aria-labelledby="link-summary-title">
      <h3 id="link-summary-title" className="font-medium break-words">
        <a
          href={playlistUrl(summary.playlistId)}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {summary.title}
          <span className="sr-only"> (opens on YouTube in a new tab)</span>
        </a>
      </h3>
      <p className="text-sm text-muted-foreground break-words">
        {summary.channelTitle} · {summary.videoCount} {summary.videoCount === 1 ? "video" : "videos"} · {formatDuration(summary.totalSec)}
      </p>
      {skipped && <p className="text-sm">{skipped}</p>}
      <div className="grid gap-2">
        <Label htmlFor="link-subject">Subject for this plan</Label>
        <Input id="link-subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={MAX_SUBJECT_LENGTH} required />
      </div>
      <p className="text-sm text-muted-foreground">
        Plan for {settings.durationDays} days at {settings.dailyMinutes} minutes a day, {settings.level} level. Change these in the form above.
      </p>
      {linksLeft !== null && linksLeft <= 3 && (
        <p className="text-sm">
          You can check {linksLeft} more {linksLeft === 1 ? "playlist link" : "playlist links"} today.
        </p>
      )}
      <Button
        type="button"
        size="lg"
        className={`justify-self-start ${wrappingButton}`}
        disabled={disabled || subject.trim().length < 2}
        onClick={() => onUse(summary, subject)}
      >
        <span className="min-w-0 break-words">Use this playlist</span>
      </Button>
    </div>
  );
}
