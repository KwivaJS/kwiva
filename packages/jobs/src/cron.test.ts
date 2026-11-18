// Cron parser tests — table cases, macros, due checks, next runs.

import { describe, expect, test } from "bun:test";

import { assertValidTimeZone, isDue, nextRun, parseCron } from "./schedule";

// 2026-10-12 is a Monday.
const monday9am = new Date(2026, 9, 12, 9, 0, 0);
const wednesdayMidnight = new Date(2026, 9, 14, 0, 0, 0);

describe("parseCron", () => {
  test("parses every-minute wildcards", () => {
    const schedule = parseCron("* * * * *");
    expect(schedule.minute.size).toBe(60);
    expect(schedule.hour.size).toBe(24);
    expect(schedule.dayOfMonth.size).toBe(31);
    expect(schedule.month.size).toBe(12);
    expect(schedule.dayOfWeek.size).toBe(7);
  });

  test("expands macros", () => {
    expect(parseCron("@hourly").minute).toEqual(new Set([0]));
    expect(parseCron("@hourly").hour.size).toBe(24);
    expect(parseCron("@daily").hour).toEqual(new Set([0]));
    expect(parseCron("@midnight").hour).toEqual(new Set([0]));
    expect(parseCron("@weekly").dayOfWeek).toEqual(new Set([0]));
    expect(parseCron("@monthly").dayOfMonth).toEqual(new Set([1]));
    expect(parseCron("@yearly").month).toEqual(new Set([1]));
    expect(parseCron("@annually").month).toEqual(new Set([1]));
    expect(parseCron("@minutely").minute.size).toBe(60);
  });

  test("parses steps, ranges, steps over ranges, and lists", () => {
    expect(parseCron("*/15 * * * *").minute).toEqual(new Set([0, 15, 30, 45]));
    expect(parseCron("1-5 * * * *").minute).toEqual(new Set([1, 2, 3, 4, 5]));
    expect(parseCron("0-30/10 * * * *").minute).toEqual(
      new Set([0, 10, 20, 30])
    );
    expect(parseCron("5,10,15 * * * *").minute).toEqual(new Set([5, 10, 15]));
  });

  test("normalizes Sunday 7 to 0", () => {
    expect(parseCron("0 0 * * 0").dayOfWeek).toEqual(new Set([0]));
    expect(parseCron("0 0 * * 7").dayOfWeek).toEqual(new Set([0]));
  });

  test("rejects malformed expressions", () => {
    for (const expr of [
      "* * * *",
      "* * * * * *",
      "61 * * * *",
      "*/0 * * * *",
      "5-2 * * * *",
      "abc * * * *",
      "@nope",
      "* * * * 8",
      "* * 0 * *",
    ]) {
      expect(() => parseCron(expr), expr).toThrow(TypeError);
    }
  });
});

describe("isDue", () => {
  test("matches minute/hour fields", () => {
    expect(isDue("0 9 * * *", monday9am)).toBe(true);
    expect(isDue("30 9 * * *", monday9am)).toBe(false);
    expect(isDue("*/30 9 * * *", new Date(2026, 9, 12, 9, 30, 0))).toBe(true);
    expect(isDue("*/30 9 * * *", new Date(2026, 9, 12, 9, 15, 0))).toBe(false);
  });

  test("matches day of week", () => {
    expect(isDue("0 9 * * 1", monday9am)).toBe(true);
    expect(isDue("0 9 * * 2", monday9am)).toBe(false);
  });

  test("day-of-month and day-of-week use OR when both restricted", () => {
    // Oct 14 2026 is a Wednesday: dom matches, dow (Friday) does not.
    expect(isDue("0 0 14 * 5", wednesdayMidnight)).toBe(true);
    // Neither matches.
    expect(isDue("0 0 15 * 5", wednesdayMidnight)).toBe(false);
    // Unrestricted dom defers to dow: Wednesday is not Friday.
    expect(isDue("0 0 * * 5", wednesdayMidnight)).toBe(false);
    // Unrestricted dow defers to dom.
    expect(isDue("0 0 14 * *", wednesdayMidnight)).toBe(true);
  });
});

describe("nextRun", () => {
  test("finds the next run later the same day", () => {
    const from = new Date(2026, 9, 12, 8, 0, 0);
    expect(nextRun("0 9 * * *", from)).toEqual(new Date(2026, 9, 12, 9, 0, 0));
  });

  test("rolls to the next day when today's slot passed (strictly after)", () => {
    const from = new Date(2026, 9, 12, 9, 0, 0);
    expect(nextRun("0 9 * * *", from)).toEqual(new Date(2026, 9, 13, 9, 0, 0));
  });

  test("finds the next weekly slot", () => {
    const from = new Date(2026, 9, 12, 8, 0, 0); // Monday
    expect(nextRun("0 0 * * 3", from)).toEqual(new Date(2026, 9, 14, 0, 0, 0));
  });

  test("every-minute truncates seconds and steps one minute", () => {
    const from = new Date(2026, 9, 12, 9, 0, 45);
    expect(nextRun("* * * * *", from)).toEqual(new Date(2026, 9, 12, 9, 1, 0));
  });

  test("throws for impossible schedules instead of looping forever", () => {
    expect(() => nextRun("0 0 30 2 *", new Date(2026, 9, 12))).toThrow();
  });
});

describe("time zones", () => {
  // 2026-01-15T14:00:00Z is 09:00 in New York (EST, UTC-5) and 14:00 UTC.
  const nineInNewYork = new Date("2026-01-15T14:00:00Z");

  test("isDue evaluates in the zone wall clock", () => {
    expect(isDue("0 9 * * *", nineInNewYork, "America/New_York")).toBe(true);
    expect(isDue("0 14 * * *", nineInNewYork, "America/New_York")).toBe(false);
    expect(isDue("0 14 * * *", nineInNewYork, "UTC")).toBe(true);
  });

  test("nextRun finds zone wall-clock slots", () => {
    const from = new Date("2026-01-15T13:00:00Z"); // 08:00 EST
    expect(nextRun("0 9 * * *", from, "America/New_York")).toEqual(
      new Date("2026-01-15T14:00:00Z")
    );
  });

  test("day boundaries follow the zone", () => {
    // 2026-01-15T04:00:00Z is still Jan 14 in New York (23:00 EST).
    const late = new Date("2026-01-15T04:00:00Z");
    expect(isDue("0 23 14 1 *", late, "America/New_York")).toBe(true);
    expect(isDue("0 23 14 1 *", late, "UTC")).toBe(false);
  });

  test("unknown zones throw TypeError", () => {
    expect(() => isDue("* * * * *", new Date(), "Nope/Nowhere")).toThrow(
      TypeError
    );
    expect(() => nextRun("* * * * *", new Date(), "Nope/Nowhere")).toThrow(
      TypeError
    );
    expect(() => assertValidTimeZone("Nope/Nowhere")).toThrow(TypeError);
    expect(() => assertValidTimeZone("America/New_York")).not.toThrow();
  });
});
