// 5-field cron parser + macros. The public shape stays framework-owned;
// scheduling evaluation is delegated to Croner, sealed in @kwivajs/jobs.
//
// Fields: minute(0-59) hour(0-23) day-of-month(1-31) month(1-12)
// day-of-week(0-6, 7 = Sunday). Each field accepts `*`, `*/step`,
// `a-b`, `a-b/step`, `n`, `n/step`, and comma lists. Macros: `@yearly`,
// `@annually`, `@monthly`, `@weekly`, `@daily`, `@midnight`, `@hourly`,
// `@minutely`. Day-of-month and day-of-week follow OR semantics.

import { Cron } from "croner";

import { assertValidTimeZone } from "./timezone";

/** Parsed cron schedule (immutable sets per field). */
export interface CronSchedule {
  readonly minute: ReadonlySet<number>;
  readonly hour: ReadonlySet<number>;
  readonly dayOfMonth: ReadonlySet<number>;
  readonly month: ReadonlySet<number>;
  readonly dayOfWeek: ReadonlySet<number>;
}

const MACROS: Record<string, string> = {
  "@yearly": "0 0 1 1 *",
  "@annually": "0 0 1 1 *",
  "@monthly": "0 0 1 * *",
  "@weekly": "0 0 * * 0",
  "@daily": "0 0 * * *",
  "@midnight": "0 0 * * *",
  "@hourly": "0 * * * *",
  "@minutely": "* * * * *",
};

function parseField(
  raw: string,
  min: number,
  max: number,
  name: string
): Set<number> {
  const out = new Set<number>();
  const parts = raw.split(",");
  if (parts.length === 0 || parts.some((part) => part.length === 0)) {
    throw new TypeError(`cron ${name} field is empty in "${raw}"`);
  }
  for (const part of parts) {
    const [rangeRaw, stepRaw] = part.split("/");
    if (stepRaw !== undefined && !/^\d+$/.test(stepRaw)) {
      throw new TypeError(`cron ${name} step must be a number in "${part}"`);
    }
    const step = stepRaw === undefined ? 1 : Number(stepRaw);
    if (!Number.isInteger(step) || step < 1) {
      throw new TypeError(`cron ${name} step must be >= 1 in "${part}"`);
    }
    let from: number;
    let to: number;
    if (rangeRaw === "*" || rangeRaw === undefined || rangeRaw === "") {
      from = min;
      to = max;
    } else if (rangeRaw.includes("-")) {
      const [a, b] = rangeRaw.split("-");
      if (
        a === undefined ||
        b === undefined ||
        !/^\d+$/.test(a) ||
        !/^\d+$/.test(b)
      ) {
        throw new TypeError(`cron ${name} range is invalid in "${part}"`);
      }
      from = Number(a);
      to = Number(b);
      if (from > to) {
        throw new TypeError(`cron ${name} range is reversed in "${part}"`);
      }
    } else {
      if (!/^\d+$/.test(rangeRaw)) {
        throw new TypeError(`cron ${name} value is invalid in "${part}"`);
      }
      from = Number(rangeRaw);
      to = stepRaw === undefined ? Number(rangeRaw) : max;
    }
    if (from < min || to > max) {
      throw new TypeError(
        `cron ${name} out of range ${String(min)}-${String(max)} in "${part}"`
      );
    }
    for (let value = from; value <= to; value += step) out.add(value);
  }
  return out;
}

/** Parse a 5-field expression or `@macro` (throws `TypeError` if invalid). */
export function parseCron(expr: string): CronSchedule {
  const expanded = MACROS[expr] ?? expr;
  const fields = expanded.trim().split(/\s+/);
  if (fields.length !== 5) {
    throw new TypeError(
      `cron expression must have 5 fields, got ${String(fields.length)} in "${expr}"`
    );
  }
  const [minute, hour, dayOfMonth, month, dayOfWeek] = fields as [
    string,
    string,
    string,
    string,
    string,
  ];
  const parsed = [
    parseField(minute, 0, 59, "minute"),
    parseField(hour, 0, 23, "hour"),
    parseField(dayOfMonth, 1, 31, "day of month"),
    parseField(month, 1, 12, "month"),
    parseField(dayOfWeek, 0, 7, "day of week"),
  ] as const;
  // Normalize Sunday: 7 → 0.
  const dow = new Set<number>();
  for (const value of parsed[4]) dow.add(value === 7 ? 0 : value);
  return {
    minute: parsed[0],
    hour: parsed[1],
    dayOfMonth: parsed[2],
    month: parsed[3],
    dayOfWeek: dow,
  };
}

function cronFor(expr: string, timeZone?: string): Cron {
  // parseCron owns the Kwiva error contract (TypeError, 5 fields only).
  parseCron(expr);
  if (timeZone !== undefined) assertValidTimeZone(timeZone);
  return new Cron(MACROS[expr] ?? expr, {
    mode: "5-part",
    paused: true,
    domAndDow: false,
    ...(timeZone === undefined ? {} : { timezone: timeZone }),
  });
}

/** True when `expr` is due at `date` (minute precision). */
export function isDue(expr: string, date: Date, timeZone?: string): boolean {
  return cronFor(expr, timeZone).match(date);
}

/**
 * Previous run before `from` (a run in the same second is included).
 * Returns `undefined` when the schedule has no earlier run.
 */
export function previousRun(
  expr: string,
  from: Date = new Date(),
  timeZone?: string
): Date | undefined {
  return cronFor(expr, timeZone).previousRuns(1, from)[0];
}

/** Next run strictly after `from`. Throws when no run exists. */
export function nextRun(
  expr: string,
  from: Date = new Date(),
  timeZone?: string
): Date {
  const next = cronFor(expr, timeZone).nextRun(from);
  if (next === null) {
    throw new Error(`cron expression "${expr}" has no upcoming run`);
  }
  return next;
}
