/** True if `value` is a timezone name the runtime understands. */
export function isValidTimeZone(value: string): boolean {
  if (!value || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** This device's timezone (browser only). */
export function deviceTimeZone(): string | null {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
}

/** Whether two names mean the same zone; old names such as Asia/Calcutta are still in use. */
export function sameTimeZone(a: string, b: string): boolean {
  const canonical = (zone: string) =>
    isValidTimeZone(zone) ? new Intl.DateTimeFormat("en-US", { timeZone: zone }).resolvedOptions().timeZone : zone;
  return canonical(a) === canonical(b);
}
