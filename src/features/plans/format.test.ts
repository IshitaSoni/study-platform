import { describe, expect, it } from "vitest";
import { formatDuration, playlistUrl } from "./format";

describe("formatDuration", () => {
  it.each([
    [45 * 60, "45 min"],
    [3600, "1 h"],
    [7500, "2 h 5 min"],
    [89, "1 min"],
    [10, "1 min"],
    [59 * 3600 + 30 * 60, "59 h 30 min"],
  ])("%i seconds -> %s", (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected);
  });
});

describe("playlistUrl", () => {
  it("links to the YouTube playlist page", () => {
    expect(playlistUrl("PLabc_123-xyz")).toBe("https://www.youtube.com/playlist?list=PLabc_123-xyz");
  });
  it("escapes anything unusual in an id", () => {
    expect(playlistUrl("a&b=c")).toBe("https://www.youtube.com/playlist?list=a%26b%3Dc");
  });
});
