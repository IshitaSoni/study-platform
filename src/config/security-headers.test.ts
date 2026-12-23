import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, securityHeaders } from "./security-headers";

const directive = (csp: string, name: string) =>
  csp.split("; ").find((d) => d.startsWith(`${name} `))?.slice(name.length + 1).split(" ") ?? [];

describe("security headers", () => {
  const csp = contentSecurityPolicy({ dev: false });

  it("lets the YouTube player load and play", () => {
    expect(directive(csp, "script-src")).toContain("https://www.youtube.com");
    expect(directive(csp, "frame-src")).toEqual(["https://www.youtube.com"]);
  });

  it("blocks framing, plugins and other origins", () => {
    expect(directive(csp, "frame-ancestors")).toEqual(["'none'"]);
    expect(directive(csp, "object-src")).toEqual(["'none'"]);
    expect(directive(csp, "default-src")).toEqual(["'self'"]);
    expect(directive(csp, "connect-src")).toEqual(["'self'"]);
    expect(csp).toContain("upgrade-insecure-requests");
  });

  it("allows eval and the reload socket in development only", () => {
    expect(csp).not.toContain("unsafe-eval");
    const dev = contentSecurityPolicy({ dev: true });
    expect(directive(dev, "script-src")).toContain("'unsafe-eval'");
    expect(directive(dev, "connect-src")).toContain("ws:");
  });

  it("sends the other headers", () => {
    const headers = Object.fromEntries(securityHeaders({ dev: false }).map((h) => [h.key, h.value]));
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["Permissions-Policy"]).toContain("camera=()");
    expect(headers["Permissions-Policy"]).not.toContain("autoplay");
    expect(headers["X-Robots-Tag"]).toBe("noindex, nofollow");
  });
});
