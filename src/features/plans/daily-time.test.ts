import { describe, expect, it } from "vitest";
import { dailyTimeFromParts, formatDailyTime, splitDailyTime } from "./daily-time";

describe("daily time as hours and minutes", () => {
  it("formats minutes the same way everywhere", () => {
    expect(formatDailyTime(90)).toBe("1 h 30 min");
    expect(formatDailyTime(60)).toBe("1 h");
    expect(formatDailyTime(45)).toBe("45 min");
    expect(formatDailyTime(600)).toBe("10 h");
  });

  it("splits minutes into the two fields and joins them back", () => {
    expect(splitDailyTime(90)).toEqual({ hours: "1", minutes: "30" });
    expect(splitDailyTime(45)).toEqual({ hours: "0", minutes: "45" });
    expect(dailyTimeFromParts("1", "30")).toEqual({ ok: true, minutes: 90 });
    expect(dailyTimeFromParts("", "45")).toEqual({ ok: true, minutes: 45 });
    expect(dailyTimeFromParts("2", "")).toEqual({ ok: true, minutes: 120 });
  });

  it("keeps the limits: 10 min to 10 h", () => {
    expect(dailyTimeFromParts("0", "10")).toEqual({ ok: true, minutes: 10 });
    expect(dailyTimeFromParts("10", "0")).toEqual({ ok: true, minutes: 600 });
    expect(dailyTimeFromParts("0", "9")).toEqual({ ok: false, message: "Choose at least 10 min a day." });
    expect(dailyTimeFromParts("10", "1")).toEqual({ ok: false, message: "Choose 10 h a day or less." });
    expect(dailyTimeFromParts("12", "0")).toEqual({ ok: false, message: "Choose 10 h a day or less." });
  });

  it("asks for a time when both fields are 0 or empty", () => {
    const message = "Enter your study time a day, at least 10 min.";
    expect(dailyTimeFromParts("0", "0")).toEqual({ ok: false, message });
    expect(dailyTimeFromParts("", "")).toEqual({ ok: false, message });
  });

  it.each([
    ["1.5", "0", "Use a whole number of hours."],
    ["-1", "0", "Use a whole number of hours."],
    ["abc", "0", "Use a whole number of hours."],
    ["1", "60", "Use a whole number of minutes from 0 to 59."],
    ["1", "-5", "Use a whole number of minutes from 0 to 59."],
    ["1", "1e1", "Use a whole number of minutes from 0 to 59."],
  ])("refuses %j h %j min", (hours, minutes, message) => {
    expect(dailyTimeFromParts(hours, minutes)).toEqual({ ok: false, message });
  });
});
