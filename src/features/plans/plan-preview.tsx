"use client";

import { formatDailyTime } from "./daily-time";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDuration, playlistUrl } from "./format";
import type { PreviewState } from "./plan-actions";

type Ok = Extract<PreviewState, { status: "ok" }>;

export type PreviewChange = { durationDays?: number; dailyMinutes?: number; skipped?: number[] };

const SHOWN_DAYS = 14;

function dayLabel(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export function PlanPreview({
  state,
  busy,
  creating,
  error,
  onChange,
  onConfirm,
}: {
  state: Ok;
  busy: boolean;
  creating: boolean;
  error: string;
  onChange: (change: PreviewChange) => void;
  onConfirm: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const { request, playlist, proposed, preview } = state;
  const days = showAll ? preview.days : preview.days.slice(0, SHOWN_DAYS);
  const skipped = new Set(request.skipped);
  const showSkipChoices = !preview.fits || skipped.size > 0;
  const options = preview.options;

  function toggleSection(index: number, include: boolean) {
    const next = new Set(skipped);
    if (include) next.delete(index);
    else next.add(index);
    onChange({ skipped: [...next].sort((a, b) => a - b) });
  }

  return (
    <section aria-labelledby="preview-heading" aria-busy={busy} className="grid gap-5 text-left">
      <div className="grid gap-1">
        <h2 id="preview-heading" className="text-lg font-semibold">
          Your plan
        </h2>
        <p>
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
            by {playlist.channelTitle} · {playlist.videoCount} videos ·{" "}
            {formatDuration(preview.totalSeconds)}
          </span>
        </p>
        <p className="text-sm text-muted-foreground">
          {request.durationDays} days at {formatDailyTime(request.dailyMinutes)} a day, starting{" "}
          {dayLabel(preview.days[0].date)}.
        </p>
      </div>

      {preview.fits ? (
        <p role="status" className="rounded-xl border bg-card p-4">
          This plan fits your time. It finishes on {dayLabel(preview.endDate)}.
        </p>
      ) : (
        <div role="alert" className="grid gap-3 rounded-xl border border-destructive/50 bg-card p-4">
          <p className="font-medium">This plan does not fit your time.</p>
          <p className="text-sm">
            It needs {preview.daysNeeded} days, including a catch-up day every 7th day, and you
            chose {preview.daysAvailable}. Pick one way to make it fit:
          </p>
          <div className="flex flex-wrap gap-3">
            {options?.extendToDays != null && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={busy}
                onClick={() => onChange({ durationDays: options.extendToDays! })}
              >
                Make it {options.extendToDays} days
              </Button>
            )}
            {options?.dailyMinutes != null && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={busy}
                onClick={() => onChange({ dailyMinutes: options.dailyMinutes! })}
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
          <p className="text-sm text-muted-foreground">
            Or leave out sections you do not need, below.
          </p>
        </div>
      )}

      {!state.request.namedByAi && (
        <p className="text-sm text-muted-foreground">
          The AI could not name the sections this time, so the course was split into parts of
          similar length.{state.aiNote && ` ${state.aiNote}`}
        </p>
      )}

      {showSkipChoices && (
        <fieldset className="grid gap-2" disabled={busy}>
          <legend className="font-medium">Sections to include</legend>
          {proposed.map((section, index) => {
            const included = !skipped.has(index);
            const onlyOne = included && proposed.length - skipped.size === 1;
            return (
              <label key={index} className="flex items-start gap-3 rounded-lg border p-3">
                <input
                  type="checkbox"
                  className="mt-1 size-4"
                  checked={included}
                  disabled={onlyOne}
                  onChange={(e) => toggleSection(index, e.target.checked)}
                />
                <span>
                  {section.name}
                  <span className="block text-sm text-muted-foreground">
                    {section.videoCount} videos · {formatDuration(section.seconds)}
                  </span>
                </span>
              </label>
            );
          })}
        </fieldset>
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
          disabled={!preview.fits || busy || creating}
          onClick={onConfirm}
        >
          {creating ? "Saving…" : "Start this plan"}
        </Button>
        {!preview.fits && (
          <p className="text-sm text-muted-foreground">
            Choose one of the options above to make the plan fit, then you can start it.
          </p>
        )}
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
