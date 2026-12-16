import { describe, expect, it } from "vitest";
import { formatDuration, formatLongDate, formatShortDate, playlistUrl, formatTimestamp } from "./format";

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

describe("formatTimestamp", () => {
  it("shows minutes and seconds, and hours when needed", () => {
    expect(formatTimestamp(0)).toBe("0:00");
    expect(formatTimestamp(245)).toBe("4:05");
    expect(formatTimestamp(3723)).toBe("1:02:03");
  });
});

describe("formatLongDate", () => {
  it("writes the day, month name and year, without shifting the date", () => {
    expect(formatLongDate("2027-01-25")).toBe("25 January 2027");
    expect(formatLongDate("2026-12-31")).toBe("31 December 2026");
  });
});

describe("formatShortDate", () => {
  it("writes the weekday, day and short month, without shifting the date", () => {
    expect(formatShortDate("2026-12-01")).toBe("Tue 1 Dec");
  });
});
