"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dailyTimeFromParts, splitDailyTime } from "./daily-time";
import { DailyTimeInput } from "./daily-time-input";
import { daysForTime, paceLine, parseDays, timeForDays, type PaceMode } from "./pace";

/**
 * Days and time a day for a plan that does not fit, each worked out from the other in the
 * browser (`daysNeededFor`, the planner's own count): no server or AI call while typing.
 * Whichever field the student edits last is kept, and the other follows; the radio buttons
 * say which. Valid pairs are passed up with `onChange`, so the totals above update at once.
 */
export function PaceEditor({
  videoSeconds,
  startDate,
  durationDays,
  dailyMinutes,
  onChange,
  onValidity,
}: {
  /** Lengths of the chosen sections' videos, in playlist order. */
  videoSeconds: readonly number[];
  startDate: string;
  durationDays: number;
  dailyMinutes: number;
  onChange: (pace: { durationDays: number; dailyMinutes: number }) => void;
  /** False while a field holds a value that cannot be used, so the plan cannot be started with stale numbers. */
  onValidity: (valid: boolean) => void;
}) {
  const [daysText, setDaysText] = useState(String(durationDays));
  const [time, setTime] = useState(splitDailyTime(dailyMinutes));
  const [mode, setMode] = useState<PaceMode>("keepTime");
  const [message, setMessage] = useState<string | null>(null);
  // The pair this editor last showed. A different pair from outside (a quick-fix button, a
  // new preview) replaces what is in the fields.
  const [shown, setShown] = useState({ durationDays, dailyMinutes });
  if (shown.durationDays !== durationDays || shown.dailyMinutes !== dailyMinutes) {
    setShown({ durationDays, dailyMinutes });
    setDaysText(String(durationDays));
    setTime(splitDailyTime(dailyMinutes));
    setMessage(null);
  }

  function emit(days: number, minutes: number) {
    setShown({ durationDays: days, dailyMinutes: minutes });
    setMessage(null);
    onValidity(true);
    onChange({ durationDays: days, dailyMinutes: minutes });
  }

  function refuse(text: string | null) {
    setMessage(text);
    onValidity(false);
  }

  /** Time a day is kept: days follow. */
  function fromTime(next: { hours: string; minutes: string }) {
    const parsed = dailyTimeFromParts(next.hours, next.minutes);
    if (!parsed.ok) return refuse(null); // the time fields show their own message
    const days = daysForTime(videoSeconds, parsed.minutes);
    if (!days.ok) return refuse(days.message);
    setDaysText(String(days.value));
    emit(days.value, parsed.minutes);
  }

  /** Days are kept: time a day follows, rounded up to the next 5 minutes. */
  function fromDays(text: string) {
    const days = parseDays(text);
    if (!days.ok) return refuse(days.message);
    const minutes = timeForDays(videoSeconds, days.value);
    if (!minutes.ok) return refuse(minutes.message);
    setTime(splitDailyTime(minutes.value));
    emit(days.value, minutes.value);
  }

  const timeOk = dailyTimeFromParts(time.hours, time.minutes).ok;
  const daysOk = parseDays(daysText).ok;
  const line = timeOk && daysOk && message === null ? paceLine(videoSeconds, dailyMinutes, startDate) : null;

  return (
    <fieldset className="grid min-w-0 gap-3 rounded-lg border p-3">
      <legend className="px-1 font-medium">Choose your pace</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid content-start gap-2">
          <Label htmlFor="pace-days">Days</Label>
          <Input
            id="pace-days"
            type="number"
            inputMode="numeric"
            min={1}
            max={365}
            value={daysText}
            aria-describedby="pace-line"
            onChange={(e) => {
              setDaysText(e.target.value);
              setMode("keepDays");
              fromDays(e.target.value);
            }}
            className="w-28"
          />
        </div>
        <DailyTimeInput
          idPrefix="pace"
          hours={time.hours}
          minutes={time.minutes}
          describedBy="pace-line"
          onChange={(next) => {
            setTime(next);
            setMode("keepTime");
            fromTime(next);
          }}
        />
      </div>

      <div role="radiogroup" aria-label="When one changes" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <label className="flex min-h-10 cursor-pointer items-center gap-2">
          <input
            type="radio"
            name="pace-mode"
            className="size-4 accent-primary"
            checked={mode === "keepTime"}
            onChange={() => {
              setMode("keepTime");
              fromTime(time);
            }}
          />
          Keep my time a day
        </label>
        <label className="flex min-h-10 cursor-pointer items-center gap-2">
          <input
            type="radio"
            name="pace-mode"
            className="size-4 accent-primary"
            checked={mode === "keepDays"}
            onChange={() => {
              setMode("keepDays");
              fromDays(daysText);
            }}
          />
          Keep my number of days
        </label>
      </div>

      <div id="pace-line" aria-live="polite" className="text-sm">
        {message && (
          <p role="alert" className="text-destructive">
            {message}
          </p>
        )}
        {line && <p>{line}</p>}
      </div>
    </fieldset>
  );
}
