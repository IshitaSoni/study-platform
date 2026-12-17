import { describe, expect, it } from "vitest";
import { postSignInPath } from "./post-sign-in";

describe("postSignInPath", () => {
  it("sends a student with no plans to the plan form", () => {
    expect(postSignInPath(null, false)).toBe("/plans/new");
  });

  it("sends a student with any plan to the dashboard", () => {
    expect(postSignInPath(null, true)).toBe("/dashboard");
  });

  it.each(["/", "/dashboard", "/dashboard?x=1", "/#top"])("treats %s as the normal landing place", (next) => {
    expect(postSignInPath(next, false)).toBe("/plans/new");
    expect(postSignInPath(next, true)).toBe("/dashboard");
  });

  it("keeps a specific internal page the student asked for", () => {
    expect(postSignInPath("/plans/123", true)).toBe("/plans/123");
    expect(postSignInPath("/plans/new?subject=x", true)).toBe("/plans/new?subject=x");
  });

  it.each(["https://evil.com", "//evil.com", "/\\evil.com", "/..//evil.com", "javascript:alert(1)", ""])(
    "ignores the unsafe target %j and applies the rule",
    (next) => {
      expect(postSignInPath(next, false)).toBe("/plans/new");
      expect(postSignInPath(next, true)).toBe("/dashboard");
    },
  );
});
