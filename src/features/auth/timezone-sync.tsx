"use client";

import { useEffect } from "react";
import { saveInitialTimezone } from "./actions";

/** Rendered only while the profile still has the default timezone. */
export function TimezoneSync() {
  useEffect(() => {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (timezone && timezone !== "UTC") {
      // A failure is harmless: it is retried on the next visit.
      saveInitialTimezone(timezone).catch(() => {});
    }
  }, []);
  return null;
}
