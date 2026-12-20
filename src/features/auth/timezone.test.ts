import { describe, expect, it } from "vitest";
import { isValidTimeZone, sameTimeZone } from "./timezone";

describe("isValidTimeZone", () => {
  it("accepts IANA names", () => {
    expect(isValidTimeZone("Asia/Kolkata")).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
  });

  it("rejects anything else", () => {
    expect(isValidTimeZone("")).toBe(false);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
    expect(isValidTimeZone("a".repeat(100))).toBe(false);
  });
});

describe("sameTimeZone", () => {
  it("treats old and new names of one zone as the same", () => {
    expect(sameTimeZone("Asia/Calcutta", "Asia/Kolkata")).toBe(true);
    expect(sameTimeZone("Asia/Kolkata", "Asia/Colombo")).toBe(false);
  });
});
