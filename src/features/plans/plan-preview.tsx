"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { selectionTotals } from "./build-plan";
import { choiceOf, clearAll, sameChoice, selectAll, toggleSection, type PlanChoice } from "./choice";
import { DAYS_EXPLAINED, formatDailyTime } from "./daily-time";
import { formatDuration, playlistUrl } from "./format";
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
  if (syncedRequest !== request) {
    setSyncedRequest(request);
    if (sent === null || sameChoice(choice, sent)) setChoice(serverChoice);
    setSent(null);
  }

  const sectionLengths = useMemo(() => proposed.map((s) => ({ videoSeconds: s.videoSeconds })), [proposed]);
  const totals = useMemo(() => selectionTotals({ sections: sectionLengths, ...choice }), [sectionLengths, choice]);
  const changed = !sameChoice(choice, serverChoice);
  const skipped = new Set(choice.skipped);
  const days = showAll ? preview.days : preview.days.slice(0, SHOWN_DAYS);
  const options = totals.options;
  const noSections = totals.fits === null;
  // The chosen sections' video lengths, for the pace editor.
  const keptSeconds = useMemo(
    () => proposed.flatMap((s, i) => (choice.skipped.includes(i) ? [] : s.videoSeconds)),
    [proposed, choice.skipped],
  );
  // Once the student uses the pace editor it stays open, even after the plan fits.
  const [paceOpen, setPaceOpen] = useState(false);
  // False while the pace editor holds a value that cannot be used.
  const [paceValid, setPaceValid] = useState(true);
  const showPace = !noSections && (totals.fits === false || paceOpen);
  const paceOk = !showPace || paceValid;
  const pace = showPace ? (
    <PaceEditor
      videoSeconds={keptSeconds}
      startDate={preview.days[0].date}
      durationDays={choice.durationDays}
      dailyMinutes={choice.dailyMinutes}
      onChange={(next) => {
        setPaceOpen(true);
        setChoice((current) => ({ ...current, ...next }));
      }}
      onValidity={setPaceValid}
    />
  ) : null;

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
      <div>
        {noSections ? (
          <p className="rounded-xl border border-destructive/50 bg-card p-4">{NO_SECTIONS}</p>
        ) : (
          // One box whether or not the plan fits, so the pace editor inside it keeps what the
          // student typed when the plan starts to fit.
          <div
            className={`grid gap-3 rounded-xl border bg-card p-4 ${totals.fits ? "" : "border-destructive/50"}`}
          >
            {totals.fits ? (
              <p>
                This plan fits your time: it needs {totals.daysNeeded} of your {totals.daysAvailable} days
                {!changed && `, and finishes on ${dayLabel(preview.endDate)}`}.
                <span className="mt-1 block text-sm text-muted-foreground">{DAYS_EXPLAINED}</span>
              </p>
            ) : (
              <>
                <p className="font-medium">This plan does not fit your time.</p>
                <p className="text-sm">
                  It needs {totals.daysNeeded} days and you chose {totals.daysAvailable}. Set your own
                  pace below, or use a shortcut:
                </p>
                <p className="text-sm text-muted-foreground">{DAYS_EXPLAINED}</p>
                <div className="flex flex-wrap gap-3">
                  {options?.extendToDays != null && (
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      onClick={() => {
                      setPaceValid(true);
                      setChoice({ ...choice, durationDays: options.extendToDays! });
                    }}
                    >
                      Make it {options.extendToDays} days
                    </Button>
                  )}
                  {options?.dailyMinutes != null && (
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      onClick={() => {
                      setPaceValid(true);
                      setChoice({ ...choice, dailyMinutes: options.dailyMinutes! });
                    }}
                    >
                      Study {formatDailyTime(options.dailyMinutes)} a day
                    </Button>
                  )}
                </div>
                {options?.extendToDays == null && options?.dailyMinutes == null && (
                  <p className="text-sm">
                    Neither a longer plan nor more daily time is enough, so leave out some sections
                    below or choose a shorter playlist.
                  </p>
                )}
              </>
            )}
            {pace}
            {!totals.fits && (
              <p className="text-sm text-muted-foreground">Or leave out sections you do not need, below.</p>
            )}
          </div>
        )}
      </div>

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
            Your choices have changed. The sections and days below are still for your earlier
            choices until you update the plan.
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
