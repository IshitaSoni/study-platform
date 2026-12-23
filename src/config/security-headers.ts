/**
 * Security headers for every response. Pure, so the policy is unit tested.
 *
 * No nonces: the app uses Partial Prerendering (cacheComponents), whose static shells cannot
 * carry a per-request nonce, and Next.js streams its page data in inline scripts. So scripts
 * are limited to this site and YouTube's player API, plus inline scripts.
 */
export const YOUTUBE_ORIGIN = "https://www.youtube.com";

export function contentSecurityPolicy({ dev }: { dev: boolean }): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // 'unsafe-inline': Next.js's inline page data (see above). 'unsafe-eval' only for dev tools.
    // www.youtube.com: the IFrame Player API (iframe_api and the widget script it loads).
    "script-src": ["'self'", "'unsafe-inline'", YOUTUBE_ORIGIN, ...(dev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:"],
    "font-src": ["'self'"],
    // The browser talks only to this site (Supabase is called from the server). ws: for dev reload.
    "connect-src": ["'self'", ...(dev ? ["ws:"] : [])],
    // Video plays only in YouTube's official embed.
    "frame-src": [YOUTUBE_ORIGIN],
    "media-src": ["'self'"],
    "object-src": ["'none'"],
    "worker-src": ["'self'", "blob:"],
    "base-uri": ["'self'"],
    // Google sign-in posts to this site, which redirects to Supabase and then Google.
    "form-action": ["'self'", "https://*.supabase.co", "https://accounts.google.com"],
    // Nobody may put this site in a frame (clickjacking).
    "frame-ancestors": ["'none'"],
  };
  const parts = Object.entries(directives).map(([name, values]) => `${name} ${values.join(" ")}`);
  if (!dev) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}

export function securityHeaders({ dev }: { dev: boolean }): { key: string; value: string }[] {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy({ dev }) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    // For browsers that ignore frame-ancestors.
    { key: "X-Frame-Options", value: "DENY" },
    // YouTube's embed needs to know the embedding site (it refuses to play with no referrer);
    // only the origin is sent to other sites, never the path with plan or video ids.
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // Features the app never uses. Autoplay, fullscreen, encrypted media and picture in picture
    // are left at their defaults so the YouTube player keeps working.
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=(), browsing-topics=()",
    },
    // Beta: keep the site out of search engines (with robots.txt and the meta tag).
    { key: "X-Robots-Tag", value: "noindex, nofollow" },
  ];
}
