// Duration helpers.
//
// Follow the JS convention: duration builders return **milliseconds** (for
// timers, TTLs and `sleep`). Config sections whose engine takes seconds
// (Better Auth sessions, rate-limit windows) write plain seconds and say so
// in their own docs.

/** Milliseconds in one second. */
export const SECOND = 1_000;
/** Milliseconds in one minute. */
export const MINUTE = 60 * SECOND;
/** Milliseconds in one hour. */
export const HOUR = 60 * MINUTE;
/** Milliseconds in one day. */
export const DAY = 24 * HOUR;
/** Milliseconds in one week. */
export const WEEK = 7 * DAY;

/** `seconds(10) === 10_000` (milliseconds). */
export const seconds = (count: number): number => count * SECOND;
/** `minutes(10) === 600_000` (milliseconds). */
export const minutes = (count: number): number => count * MINUTE;
/** `hours(2) === 7_200_000` (milliseconds). */
export const hours = (count: number): number => count * HOUR;
/** `days(7) === 604_800_000` (milliseconds). */
export const days = (count: number): number => count * DAY;
/** `weeks(1) === 604_800_000` (milliseconds). */
export const weeks = (count: number): number => count * WEEK;

/** Resolve after `ms` milliseconds (the one sanctioned timer helper). */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
