"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dailyTimeFromParts } from "./daily-time";

/**
 * Study time a day as two small fields, "1 h 30 min". The parent keeps both as text and
 * sends whole minutes; `name` adds a hidden field with those minutes for a plain form post.
 * The server checks the minutes again, whatever the browser sent.
 */
export function DailyTimeInput({
  idPrefix,
  hours,
  minutes,
  onChange,
  name,
  describedBy,
}: {
  idPrefix: string;
  hours: string;
  minutes: string;
  onChange: (next: { hours: string; minutes: string }) => void;
  name?: string;
  /** Another element that explains the time, such as a live estimate. */
  describedBy?: string;
}) {
  const time = dailyTimeFromParts(hours, minutes);
  const messageId = `${idPrefix}-time-message`;
  const describe = [time.ok ? null : messageId, describedBy].filter(Boolean).join(" ") || undefined;

  return (
    <fieldset className="grid min-w-0 gap-2">
      <legend className="mb-2 text-sm leading-none font-medium">Time a day</legend>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
        <Input
          id={`${idPrefix}-hours`}
          type="number"
          inputMode="numeric"
          min={0}
          max={10}
          value={hours}
          onChange={(e) => onChange({ hours: e.target.value, minutes })}
          aria-invalid={!time.ok}
          aria-describedby={describe}
          className="w-20"
        />
        <Label htmlFor={`${idPrefix}-hours`} className="font-normal">
          h <span className="sr-only">(hours)</span>
        </Label>
        <Input
          id={`${idPrefix}-minutes`}
          type="number"
          inputMode="numeric"
          min={0}
          max={59}
          value={minutes}
          onChange={(e) => onChange({ hours, minutes: e.target.value })}
          aria-invalid={!time.ok}
          aria-describedby={describe}
          className="w-20"
        />
        <Label htmlFor={`${idPrefix}-minutes`} className="font-normal">
          min <span className="sr-only">(minutes)</span>
        </Label>
      </div>
      {name && <input type="hidden" name={name} value={time.ok ? String(time.minutes) : ""} />}
      {!time.ok && (
        <p id={messageId} role="alert" className="text-sm text-destructive">
          {time.message}
        </p>
      )}
    </fieldset>
  );
}
