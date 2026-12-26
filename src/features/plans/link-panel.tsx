"use client";

import { useActionState, useState, type Ref } from "react";
import { Button, wrappingButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ActivePlanNotice } from "./active-plan-notice";
import { formatDuration, playlistUrl } from "./format";
import { linkEstimate, linkPlanDefaults } from "./estimate";
import { LEVELS, MAX_SUBJECT_LENGTH } from "./input";
import { skippedText, type LinkSummary } from "./link";
import { checkPlaylistLinkAction, type LinkCheckState } from "./link-actions";

export const LINK_PANEL_ID = "paste-playlist-link";
export const LINK_INPUT_ID = "playlist-link";

const idle: LinkCheckState = { status: "idle" };

/** What the student chose for a pasted playlist, sent to the server by "Show my plan". */
export interface LinkPlanChoice {
  subject: string;
  durationDays: string;
  dailyMinutes: string;
  level: string;
}

/**
 * "Have a playlist already? Paste its link". The server reads only the playlist id from the
 * link and checks it with YouTube (no AI). The card then asks for the plan's days, minutes and
 * level, with a live estimate worked out in the browser; only "Show my plan" asks the server
 * for the preview, and only that step may call the AI.
 */
export function LinkPanel({
  inputRef,
  highlight,
  blocked,
  busy,
  onShowPlan,
  onReset,
}: {
  inputRef: Ref<HTMLInputElement>;
  /** Draws attention to the panel: few or poor search results, or no searches left. */
  highlight: boolean;
  blocked: boolean;
  /** A preview is being built. */
  busy: boolean;
  onShowPlan: (summary: LinkSummary, choice: LinkPlanChoice) => void;
  /** The checked playlist was put aside: its preview, if any, should go too. */
  onReset: () => void;
}) {
  const [state, action, pending] = useActionState(checkPlaylistLinkAction, idle);
  // The check result whose card the student closed with "Use a different playlist".
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [link, setLink] = useState("");
  const showCard = !pending && state.status === "ok" && state.checkedAt !== dismissedAt;

  function putAside() {
    if (state.status === "ok") setDismissedAt(state.checkedAt);
    setLink("");
    onReset();
    const input = document.getElementById(LINK_INPUT_ID);
    input?.focus();
  }

  return (
    <section
      id={LINK_PANEL_ID}
      aria-labelledby="link-heading"
      className={`grid scroll-mt-6 gap-4 rounded-xl border bg-card p-5 text-left sm:p-6 ${highlight ? "border-2 border-primary" : ""}`}
    >
      <form action={action} onSubmit={onReset} className="grid gap-2">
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
            value={link}
            onChange={(e) => setLink(e.target.value)}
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

      {showCard && state.status === "ok" && (
        // Keyed by the result, so each checked playlist starts with its own defaults.
        <LinkSummaryCard
          key={`${state.summary.playlistId}:${state.checkedAt}`}
          summary={state.summary}
          linksLeft={state.linksLeft}
          busy={busy}
          blocked={blocked}
          onShowPlan={onShowPlan}
          onUseDifferent={putAside}
        />
      )}
    </section>
  );
}

function LinkSummaryCard({
  summary,
  linksLeft,
  busy,
  blocked,
  onShowPlan,
  onUseDifferent,
}: {
  summary: LinkSummary;
  linksLeft: number | null;
  busy: boolean;
  blocked: boolean;
  onShowPlan: (summary: LinkSummary, choice: LinkPlanChoice) => void;
  onUseDifferent: () => void;
}) {
  const defaults = linkPlanDefaults(summary.totalSec);
  const [subject, setSubject] = useState(summary.subject);
  const [durationDays, setDurationDays] = useState(defaults.durationDays);
  const [dailyMinutes, setDailyMinutes] = useState(defaults.dailyMinutes);
  const [level, setLevel] = useState(defaults.level);
  const skipped = skippedText(summary.skipped);
  const estimate = linkEstimate({ videoCount: summary.videoCount, totalSec: summary.totalSec, durationDays, dailyMinutes });
  const canShow = !busy && !blocked && estimate.valid && subject.trim().length >= 2;

  return (
    <div className="grid gap-4 rounded-lg border p-4" aria-labelledby="link-summary-title">
      <div className="grid gap-1">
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
        <Button type="button" variant="outline" className={`mt-1 justify-self-start ${wrappingButton}`} onClick={onUseDifferent}>
          <span className="min-w-0 break-words">Use a different playlist</span>
        </Button>
      </div>

      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (canShow) onShowPlan(summary, { subject, durationDays, dailyMinutes, level });
        }}
      >
        <div className="grid gap-2">
          <Label htmlFor="link-subject">Subject for this plan</Label>
          <Input
            id="link-subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            maxLength={MAX_SUBJECT_LENGTH}
            required
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="link-days">Duration (days)</Label>
            <Input
              id="link-days"
              type="number"
              inputMode="numeric"
              min={1}
              max={365}
              value={durationDays}
              onChange={(e) => setDurationDays(e.target.value)}
              aria-describedby="link-estimate"
              required
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="link-minutes">Daily minutes</Label>
            <Input
              id="link-minutes"
              type="number"
              inputMode="numeric"
              min={10}
              max={600}
              step={5}
              value={dailyMinutes}
              onChange={(e) => setDailyMinutes(e.target.value)}
              aria-describedby="link-estimate"
              required
            />
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="link-level">Level</Label>
          <select
            id="link-level"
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

        <div id="link-estimate" aria-live="polite" className="grid gap-1 text-sm">
          {estimate.line && <p>{estimate.line}</p>}
          {estimate.warning && (
            <p className="flex gap-2 text-amber-800 dark:text-amber-300">
              <span aria-hidden="true">⚠</span>
              <span>
                <span className="sr-only">Warning: </span>
                {estimate.warning}
              </span>
            </p>
          )}
        </div>

        {linksLeft !== null && linksLeft <= 3 && (
          <p className="text-sm">
            You can check {linksLeft} more {linksLeft === 1 ? "playlist link" : "playlist links"} today.
          </p>
        )}
        <Button type="submit" size="lg" className={`justify-self-start ${wrappingButton}`} disabled={!canShow}>
          <span className="min-w-0 break-words">{busy ? "Building your plan…" : "Show my plan"}</span>
        </Button>
      </form>
    </div>
  );
}
