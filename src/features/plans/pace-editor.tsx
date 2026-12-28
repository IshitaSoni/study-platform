"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dailyTimeFromParts, splitDailyTime } from "./daily-time";
import { DailyTimeInput } from "./daily-time-input";
import { paceFromDays, paceFromTime, paceLine, type Pace } from "./pace";

/**
 * Days and time a day. The field the student last typed in stays as typed; the other one
 * follows (marked "adjusts automatically"). Worked out in the browser with `daysNeededFor`,
 * the planner's own count: no server or AI call while typing.
 */
export function PaceEditor({
  videoSeconds,
  startDate,
  pace,
  onChange,
  onValidity,
}: {
  /** Lengths of the chosen sections' videos, in playlist order. */
  videoSeconds: readonly number[];
  startDate: string;
  pace: Pace;
  onChange: (pace: Pace) => void;
  /** False while a field holds a value that cannot be used, so the plan cannot be started with stale numbers. */
  onValidity: (valid: boolean) => void;
}) {
  const [daysText, setDaysText] = useState(String(pace.durationDays));
  const [time, setTime] = useState(splitDailyTime(pace.dailyMinutes));
  const [typed, setTyped] = useState<"days" | "time" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  // The pair the fields show. A different pair from outside (a card, Reset, a new preview)
  // replaces what is in the fields.
  const [shown, setShown] = useState(pace);
  if (shown.durationDays !== pace.durationDays || shown.dailyMinutes !== pace.dailyMinutes) {
    setShown(pace);
    setDaysText(String(pace.durationDays));
    setTime(splitDailyTime(pace.dailyMinutes));
    setTyped(null);
    setMessage(null);
    setInvalid(false);
  }

  /** `ownMessage`: the field already shows this problem itself (the time fields do). */
  function apply(result: ReturnType<typeof paceFromDays>, other: () => void, ownMessage = false) {
    if (!result.ok) {
      setMessage(ownMessage ? null : result.message);
      setInvalid(true);
      onValidity(false);
      return;
    }
    other();
    setShown(result.value);
    setMessage(null);
    setInvalid(false);
    onValidity(true);
    onChange(result.value);
  }

  const daysHint = typed === "time" ? "pace-days-hint" : undefined;
  const timeHint = typed === "days" ? "pace-time-hint" : undefined;

  return (
    <div className="grid min-w-0 gap-3">
      <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
        <div className="grid content-start gap-2">
          <Label htmlFor="pace-days">Days</Label>
          <Input
            id="pace-days"
            type="number"
            inputMode="numeric"
            min={1}
            max={365}
            value={daysText}
            aria-describedby={["pace-line", daysHint].filter(Boolean).join(" ")}
            onChange={(e) => {
              const text = e.target.value;
              setDaysText(text);
              setTyped("days");
              const result = paceFromDays(videoSeconds, text);
              apply(result, () => result.ok && setTime(splitDailyTime(result.value.dailyMinutes)));
            }}
            className="h-11 w-28 text-base"
          />
          {typed === "time" && (
            <p id="pace-days-hint" className="text-xs text-muted-foreground">
              adjusts automatically
            </p>
          )}
        </div>
        <div className="grid content-start gap-1">
          <DailyTimeInput
            idPrefix="pace"
            hours={time.hours}
            minutes={time.minutes}
            describedBy={["pace-line", timeHint].filter(Boolean).join(" ")}
            onChange={(next) => {
              setTime(next);
              setTyped("time");
              const result = paceFromTime(videoSeconds, next.hours, next.minutes);
              const timeProblem = !dailyTimeFromParts(next.hours, next.minutes).ok;
              apply(result, () => result.ok && setDaysText(String(result.value.durationDays)), timeProblem);
            }}
          />
          {typed === "days" && (
            <p id="pace-time-hint" className="text-xs text-muted-foreground">
              adjusts automatically
            </p>
          )}
        </div>
      </div>

      <div id="pace-line" aria-live="polite" className="text-sm">
        {message && (
          <p role="alert" className="text-destructive">
            {message}
          </p>
        )}
        {!invalid && <p>{paceLine(videoSeconds, pace.dailyMinutes, startDate)}</p>}
      </div>
    </div>
  );
}
