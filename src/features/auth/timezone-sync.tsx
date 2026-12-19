"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";
import { saveInitialTimezone } from "./actions";
import { deviceTimeZone } from "./timezone";

/**
 * Saves the device's timezone while the profile still has the default one (`needed`).
 * Returns a function that waits until that is done, for anything that dates something in
 * the student's timezone. A failure is harmless: it is retried on the next visit.
 */
export function useInitialTimezone(needed: boolean): () => Promise<void> {
  const saving = useRef<Promise<void> | null>(null);
  const save = useCallback(() => {
    const timezone = needed ? deviceTimeZone() : null;
    if (!timezone || timezone === "UTC") return Promise.resolve();
    saving.current ??= saveInitialTimezone(timezone).catch(() => {});
    return saving.current;
  }, [needed]);
  useEffect(() => {
    void save();
  }, [save]);
  return save;
}

/** Rendered only while the profile still has the default timezone. */
export function TimezoneSync() {
  const router = useRouter();
  const save = useInitialTimezone(true);
  useEffect(() => {
    // The page was rendered in UTC: show it again in the student's own timezone.
    if (deviceTimeZone() !== "UTC") void save().then(() => router.refresh());
  }, [save, router]);
  return null;
}
