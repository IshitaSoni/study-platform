import { describe, expect, it } from "vitest";
import { MAX_VIDEO_SCALE, MIN_VIDEO_SCALE, clampVideoScale, scaleAfterDrag, scaleAfterKey } from "./split";

describe("clampVideoScale", () => {
  it("keeps the video between its smallest and full width", () => {
    expect(clampVideoScale(10)).toBe(MIN_VIDEO_SCALE);
    expect(clampVideoScale(150)).toBe(MAX_VIDEO_SCALE);
    expect(clampVideoScale(72.4)).toBe(72);
    expect(clampVideoScale(Number.NaN)).toBe(100);
  });
});

describe("scaleAfterDrag", () => {
  it("dragging up by a quarter of the full video height shrinks it by 25%", () => {
    // 800 px column: the full video is 450 px tall.
    expect(scaleAfterDrag(100, -112.5, 800)).toBe(75);
  });

  it("dragging down makes the video bigger, up to full width", () => {
    expect(scaleAfterDrag(60, 90, 800)).toBe(80);
    expect(scaleAfterDrag(90, 1000, 800)).toBe(100);
  });

  it("ignores a column with no width", () => {
    expect(scaleAfterDrag(70, 50, 0)).toBe(70);
  });
});

describe("scaleAfterKey", () => {
  it("arrow keys move in steps; Home and End go to the ends", () => {
    expect(scaleAfterKey(100, "ArrowUp")).toBe(95);
    expect(scaleAfterKey(95, "ArrowDown")).toBe(100);
    expect(scaleAfterKey(100, "ArrowDown")).toBe(100);
    expect(scaleAfterKey(80, "Home")).toBe(MIN_VIDEO_SCALE);
    expect(scaleAfterKey(80, "End")).toBe(MAX_VIDEO_SCALE);
    expect(scaleAfterKey(80, "a")).toBeNull();
  });
});
