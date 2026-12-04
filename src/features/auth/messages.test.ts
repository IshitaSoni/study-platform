import { describe, expect, it } from "vitest";
import { GENERIC_MESSAGE, RATE_LIMIT_MESSAGE, signInErrorMessage } from "./messages";

describe("signInErrorMessage", () => {
  it("recognises rate limits", () => {
    expect(signInErrorMessage({ status: 429 })).toBe(RATE_LIMIT_MESSAGE);
    expect(signInErrorMessage({ code: "over_email_send_rate_limit" })).toBe(RATE_LIMIT_MESSAGE);
  });

  it("falls back to a generic message", () => {
    expect(signInErrorMessage({ status: 500, code: "unexpected_failure" })).toBe(GENERIC_MESSAGE);
  });
});
