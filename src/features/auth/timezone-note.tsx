"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";
import { Button, wrappingButton } from "@/components/ui/button";
import { saveTimezone } from "./actions";
import { deviceTimeZone, sameTimeZone } from "./timezone";

const noChange = () => () => {};

/** Which timezone days are counted in, with a button to use this device's if it differs. */
export function TimezoneNote({ timeZone }: { timeZone: string }) {
  const router = useRouter();
  // The server does not know the device's timezone, so the button appears after hydration.
  const device = useSyncExternalStore(noChange, deviceTimeZone, () => null);
  const [saving, startSaving] = useTransition();
  const [error, setError] = useState("");

  function change() {
    if (!device) return;
    setError("");
    startSaving(async () => {
      const result = await saveTimezone(device).catch(() => ({ ok: false }));
      if (result.ok) router.refresh();
      else setError("Could not change the timezone. Please try again.");
    });
  }

  return (
    <div className="grid justify-items-start gap-2 text-sm">
      <p>Days are counted in {timeZone.replaceAll("_", " ")}.</p>
      {device && !sameTimeZone(device, timeZone) && (
        <Button type="button" variant="outline" size="lg" disabled={saving} onClick={change} className={wrappingButton}>
          <span className="min-w-0 break-words">
            {saving ? "Saving…" : `Use this device's timezone (${device.replaceAll("_", " ")})`}
          </span>
        </Button>
      )}
      <p role="alert" className="text-destructive empty:hidden">
        {error}
      </p>
    </div>
  );
}
