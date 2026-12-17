import { describe, expect, it } from "vitest";
import { hasUnsavedText, retryDelay, saveStatusText } from "./autosave";

describe("retryDelay", () => {
  it("waits longer after each failure, up to 30 seconds", () => {
    expect([1, 2, 3, 4, 5, 50].map(retryDelay)).toEqual([2_000, 5_000, 15_000, 30_000, 30_000, 30_000]);
  });

  it("treats a bad attempt number as the first", () => {
    expect(retryDelay(0)).toBe(2_000);
  });
});

describe("saveStatusText", () => {
  it("shows Saving, Saved and Could not save", () => {
    expect(saveStatusText({ kind: "saving" })).toBe("Saving…");
    expect(saveStatusText({ kind: "saved" })).toBe("Saved");
    expect(
      saveStatusText({ kind: "retrying", message: "Could not save your note. Your text is safe here; we will try again." }),
    ).toBe("Could not save. Your text is safe here; we will try again.");
    expect(saveStatusText({ kind: "blocked", message: "This note is too long." })).toBe("Could not save. This note is too long.");
    expect(saveStatusText({ kind: "idle" })).toBe("");
  });
});

describe("hasUnsavedText", () => {
  it("is true until the latest text is saved", () => {
    expect(hasUnsavedText({ kind: "unsaved" })).toBe(true);
    expect(hasUnsavedText({ kind: "saving" })).toBe(true);
    expect(hasUnsavedText({ kind: "retrying", message: "" })).toBe(true);
    expect(hasUnsavedText({ kind: "blocked", message: "" })).toBe(true);
    expect(hasUnsavedText({ kind: "saved" })).toBe(false);
    expect(hasUnsavedText({ kind: "idle" })).toBe(false);
  });
});
