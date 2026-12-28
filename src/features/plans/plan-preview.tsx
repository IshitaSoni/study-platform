"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { selectionTotals } from "./build-plan";
import { choiceOf, clearAll, sameChoice, selectAll, toggleSection, type PlanChoice } from "./choice";
import { DAYS_EXPLAINED, formatDailyTime } from "./daily-time";
import { formatDuration, playlistUrl } from "./format";
import { paceCards, type Pace } from "./pace";
import { PaceEditor } from "./pace-editor";
import type { PreviewState } from "./plan-actions";

type Ok = Extract<PreviewState, { status: "ok" }>;

const SHOWN_DAYS = 14;
const NO_SECTIONS = "Choose at least one section to include.";

function dayLabel(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/**
 * The plan preview. Ticking sections and the quick fixes change only the choice kept here in
 * the browser, and the totals are worked out here with the scheduler (no server or AI call),
 * so the checkboxes are never disabled. The day-by-day plan comes from the server: it is
 * rebuilt when the student presses "Update my plan", and again on "Start this plan".
 */
export function PlanPreview({
  state,
  busy,
  creating,
  error,
  onUpdate,
  onConfirm,
}: {
  state: Ok;
  /** The server is rebuilding the plan. Does not lock the choices. */
  busy: boolean;
  creating: boolean;
  error: string;
  onUpdate: (choice: PlanChoice) => void;
  onConfirm: (choice: PlanChoice) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const { request, playlist, proposed, preview } = state;
  const serverChoice = choiceOf(request);

  // The choice in the browser. When a new preview arrives from the server it is adopted,
  // unless the student changed something after pressing "Update my plan".
  const [choice, setChoice] = useState<PlanChoice>(serverChoice);
  const [syncedRequest, setSyncedRequest] = useState(request);
  const [sent, setSent] = useState<PlanChoice | null>(null);
  // The days and time a day the student asked for, kept visible with a way back to them. A
  // new request from the form (not an "Update my plan") replaces it.
  const [original, setOriginal] = useState<Pace>({ durationDays: request.durationDays, dailyMinutes: request.dailyMinutes });
  if (syncedRequest !== request) {
    setSyncedRequest(request);
    if (sent === null) setOriginal({ durationDays: request.durationDays, dailyMinutes: request.dailyMinutes });
    if (sent === null || sameChoice(choice, sent)) setChoice(serverChoice);
    setSent(null);
  }

  const sectionLengths = useMemo(() => proposed.map((s) => ({ videoSeconds: s.videoSeconds })), [proposed]);
  const totals = useMemo(() => selectionTotals({ sections: sectionLengths, ...choice }), [sectionLengths, choice]);
  const changed = !sameChoice(choice, serverChoice);
  const skipped = new Set(choice.skipped);
  const days = showAll ? preview.days : preview.days.slice(0, SHOWN_DAYS);
  const noSections = totals.fits === null;
  // The chosen sections' video lengths, for the pace editor.
  const keptSeconds = useMemo(
    () => proposed.flatMap((s, i) => (choice.skipped.includes(i) ? [] : s.videoSeconds)),
    [proposed, choice.skipped],
  );
  // False while the pace editor holds a value that cannot be used.
  const [paceValid, setPaceValid] = useState(true);
  const paceOk = noSections || paceValid;
  const pace = { durationDays: choice.durationDays, dailyMinutes: choice.dailyMinutes };
  const cards = useMemo(() => paceCards(keptSeconds, original), [keptSeconds, original]);
  const startDate = preview.days[0].date;
  const atOriginal = pace.durationDays === original.durationDays && pace.dailyMinutes === original.dailyMinutes;

  function applyPace(next: Pace) {
    setPaceValid(true);
    setChoice((current) => ({ ...current, ...next }));
  }

  function update() {
    setSent(choice);
    onUpdate(choice);
  }

  return (
    <section aria-labelledby="preview-heading" aria-busy={busy} className="grid gap-5 text-left">
      <div className="grid gap-1">
        <h2 id="preview-heading" className="text-lg font-semibold">
          Your plan
        </h2>
        <p className="break-words">
          <a
            href={playlistUrl(playlist.id)}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {playlist.title}
            <span className="sr-only"> (opens on YouTube in a new tab)</span>
          </a>{" "}
          <span className="text-muted-foreground">
            by {playlist.channelTitle} · {playlist.videoCount} videos
          </span>
        </p>
        <p className="text-sm text-muted-foreground">
          {choice.durationDays} days at {formatDailyTime(choice.dailyMinutes)} a day, starting{" "}
          {dayLabel(preview.days[0].date)}.
        </p>
      </div>

      {/* One short spoken update; the box itself holds input fields, so it is not a live region. */}
      <p className="sr-only" aria-live="polite">
        {noSections
          ? NO_SECTIONS
          : totals.fits
            ? `This plan fits your time: ${totals.daysNeeded} of ${totals.daysAvailable} days.`
            : `This plan does not fit: it needs ${totals.daysNeeded} days.`}
      </p>
      {noSections ? (
        <p className="rounded-xl border border-destructive/50 bg-card p-4">{NO_SECTIONS}</p>
      ) : (
        // One box whether or not the plan fits, so the editor keeps what the student typed.
        <section
          aria-labelledby="pace-heading"
          className={`grid gap-4 rounded-xl border bg-card p-4 sm:p-5 ${totals.fits ? "" : "border-destructive/60"}`}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h3 id="pace-heading" className="font-medium">
              Your pace
            </h3>
            <p className="text-sm text-muted-foreground">
              You asked for {original.durationDays} days at {formatDailyTime(original.dailyMinutes)} a day.
              {!atOriginal && (
                <>
                  {" "}
                  <button
                    type="button"
                    className="rounded underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                    onClick={() => applyPace(original)}
                  >
                    Reset to my original numbers
                  </button>
                </>
              )}
            </p>
          </div>

          {!cards.fits && (
            <div className="grid gap-3">
              <p>
                {original.durationDays} days at {formatDailyTime(original.dailyMinutes)} a day does not fit.
                {cards.keepDays || cards.keepTime ? " Pick one, or set your own below." : ""}
              </p>
              {(cards.keepDays || cards.keepTime) && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {[cards.keepDays, cards.keepTime].map((card, i) =>
                    card ? (
                      <button
                        key={i}
                        type="button"
                        aria-pressed={card.durationDays === pace.durationDays && card.dailyMinutes === pace.dailyMinutes}
                        onClick={() => applyPace(card)}
                        className="grid min-h-16 content-start gap-1 rounded-lg border p-3 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:border-2 aria-pressed:border-primary"
                      >
                        <span className="font-medium break-words">
                          For {card.durationDays} days at {formatDailyTime(card.dailyMinutes)} a day
                        </span>
                        <span className="text-sm text-muted-foreground">
                          {i === 0 ? "Keeps your days" : "Keeps your time a day"} · starting {dayLabel(startDate)}
                        </span>
                      </button>
                    ) : null,
                  )}
                </div>
              )}
              {!cards.keepDays && !cards.keepTime && (
                <p className="text-sm">
                  Even 10 h a day or a whole year is not enough, so leave out some sections below or
                  choose a shorter playlist.
                </p>
              )}
            </div>
          )}

          <p className={totals.fits ? "" : "text-destructive"}>
            {totals.fits ? (
              <>
                <span aria-hidden="true">✓ </span>This plan fits your time: it needs {totals.daysNeeded} of your{" "}
                {totals.daysAvailable} days.
              </>
            ) : (
              <>
                {atOriginal ? "Your numbers need" : "This pace needs"} {totals.daysNeeded} days, more than the{" "}
                {totals.daysAvailable} you chose.
              </>
            )}
            <span className="mt-1 block text-sm text-muted-foreground">{DAYS_EXPLAINED}</span>
          </p>

          {!cards.fits && (cards.keepDays || cards.keepTime) && <p className="text-sm font-medium">Or set your own:</p>}
          <PaceEditor
            videoSeconds={keptSeconds}
            startDate={startDate}
            pace={pace}
            onChange={applyPace}
            onValidity={setPaceValid}
          />
        </section>
      )}

      {!state.request.namedByAi && (
        <p className="text-sm text-muted-foreground">
          The AI could not name the sections this time, so the course was split into parts of
          similar length.{state.aiNote && ` ${state.aiNote}`}
        </p>
      )}

      <fieldset className="grid min-w-0 gap-2">
        <legend className="mb-2 font-medium">Sections to include</legend>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {totals.sectionCount} of {proposed.length} sections · {totals.videoCount} videos
            {totals.videoCount > 0 && ` · ${formatDuration(totals.totalSeconds)}`}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={choice.skipped.length === 0}
              onClick={() => setChoice({ ...choice, skipped: selectAll() })}
            >
              Select all
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={choice.skipped.length === proposed.length}
              onClick={() => setChoice({ ...choice, skipped: clearAll(proposed.length) })}
            >
              Clear all
            </Button>
          </div>
        </div>
        {proposed.map((section, index) => {
          const included = !skipped.has(index);
          return (
            // The whole row is the label, so a tap anywhere on it ticks the box.
            <label
              // The list of proposed sections never changes within a preview; position is its identity.
              key={index}
              className="flex min-h-12 cursor-pointer items-start gap-3 rounded-lg border p-3 has-checked:border-primary has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
            >
              <input
                type="checkbox"
                className="mt-0.5 size-5 shrink-0 cursor-pointer accent-primary outline-none"
                checked={included}
                onChange={(e) =>
                  setChoice((current) => ({
                    ...current,
                    skipped: toggleSection(current.skipped, index, e.target.checked, proposed.length),
                  }))
                }
              />
              <span className="min-w-0 break-words">
                {section.name}
                <span className="block text-sm text-muted-foreground">
                  {section.videoCount} videos · {formatDuration(section.seconds)}
                </span>
              </span>
            </label>
          );
        })}
      </fieldset>

      {changed && (
        <div className="grid gap-2 rounded-xl border bg-card p-4">
          <p className="text-sm">
            Your choices have changed. Press Update my plan to refresh the days below.
          </p>
          <Button
            type="button"
            size="lg"
            className="justify-self-start"
            disabled={busy || noSections || !paceOk}
            onClick={update}
          >
            {busy ? "Updating…" : "Update my plan"}
          </Button>
        </div>
      )}

      <div className="grid gap-2">
        <h3 className="font-medium">Sections and quizzes</h3>
        {changed && (
          <p className="text-sm text-amber-800 dark:text-amber-300">
            <span aria-hidden="true">⚠ </span>Out of date: press Update my plan to refresh this.
          </p>
        )}
        <ol className="grid gap-2">
          {preview.sections.map((section, index) => (
            <li key={index} className="rounded-lg border p-3">
              {section.name}
              <span className="block text-sm text-muted-foreground">
                {section.videoCount} videos · {formatDuration(section.seconds)}
                {section.quizDay !== null && ` · quiz on day ${section.quizDay}`}
              </span>
            </li>
          ))}
        </ol>
      </div>

      <div className="grid gap-2">
        <h3 className="font-medium">Day by day</h3>
        {changed && (
          <p className="text-sm text-amber-800 dark:text-amber-300">
            <span aria-hidden="true">⚠ </span>Out of date: press Update my plan to refresh this.
          </p>
        )}
        <ol className="grid gap-2">
          {days.map((day) => (
            <li key={day.dayNumber} className="rounded-lg border p-3">
              <p className="font-medium">
                Day {day.dayNumber} · {dayLabel(day.date)}
              </p>
              {day.kind === "buffer" ? (
                <p className="text-sm text-muted-foreground">
                  Catch-up and revision day. No new videos.
                </p>
              ) : (
                <ul className="grid gap-1 text-sm">
                  {day.items.map((item, i) => (
                    <li key={i}>
                      {item.title}{" "}
                      <span className="text-muted-foreground">
                        ({formatDuration(item.seconds)}
                        {item.parts > 1 && `, part ${item.part} of ${item.parts}`})
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {day.quizSections.length > 0 && (
                <p className="mt-1 text-sm">Quiz: {day.quizSections.join(", ")}</p>
              )}
            </li>
          ))}
        </ol>
        {preview.days.length > SHOWN_DAYS && (
          <Button type="button" variant="outline" onClick={() => setShowAll((v) => !v)}>
            {showAll ? "Show fewer days" : `Show all ${preview.days.length} days`}
          </Button>
        )}
      </div>

      <div className="grid gap-2">
        <Button
          type="button"
          size="lg"
          disabled={totals.fits !== true || !paceOk || busy || creating}
          aria-describedby="start-plan-help"
          onClick={() => onConfirm(choice)}
        >
          {creating ? "Saving…" : "Start this plan"}
        </Button>
        <p id="start-plan-help" className="text-sm text-muted-foreground">
          {noSections
            ? NO_SECTIONS
            : !paceOk
              ? "Fix the days or time a day above first."
              : totals.fits
                ? changed
                  ? "Starting builds the plan with your latest choices."
                  : null
                : "Choose one of the options above to make the plan fit, then you can start it."}
        </p>
        <div aria-live="polite">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
