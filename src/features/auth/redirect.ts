const BASE = "http://internal.invalid";

/**
 * Returns `next` only if it is a path inside this site, otherwise `fallback`.
 * Guards against open redirects.
 */
export function safeRedirectPath(next: string | null | undefined, fallback = "/dashboard"): string {
  // Must start with a slash and contain no backslashes or control characters,
  // which browsers may rewrite into "//host".
  if (!next || !next.startsWith("/") || /[\\\u0000-\u001f\u007f]/.test(next)) return fallback;

  const url = new URL(next, BASE);
  // Check after normalisation: "//host" changes origin, "/..//host" becomes "//host".
  if (url.origin !== BASE || url.pathname.startsWith("//")) return fallback;

  return `${url.pathname}${url.search}${url.hash}`;
}
