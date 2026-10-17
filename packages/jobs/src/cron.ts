// Pure 5-field cron parser + macros (M6, batch 6.2). No engines.
//
// Fields: minute(0-59) hour(0-23) day-of-month(1-31) month(1-12)
// day-of-week(0-6, 7 = Sunday). Each field accepts `*`, `*/step`,
// `a-b`, `a-b/step`, `n`, `n/step`, and comma lists. Macros: `@yearly`,
// `@annually`, `@monthly`, `@weekly`, `@daily`, `@midnight`, `@hourly`,
// `@minutely`. `isDue` uses minute precision in local time; day-of-month
// and day-of-week follow OR semantics when both are restricted.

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

function matches(
  schedule: CronSchedule,
  minute: number,
  hour: number,
  dayOfMonth: number,
  month: number,
  dayOfWeek: number
): boolean {
  if (!schedule.minute.has(minute)) return false;
  if (!schedule.hour.has(hour)) return false;
  if (!schedule.month.has(month)) return false;
  const domRestricted = schedule.dayOfMonth.size < 31;
  const dowRestricted = schedule.dayOfWeek.size < 7;
  const domMatch = schedule.dayOfMonth.has(dayOfMonth);
  const dowMatch = schedule.dayOfWeek.has(dayOfWeek);
  if (domRestricted && dowRestricted) return domMatch || dowMatch;
  if (domRestricted) return domMatch;
  if (dowRestricted) return dowMatch;
  return true;
}

/** True when `expr` is due at `date` (minute precision, local time). */
export function isDue(expr: string, date: Date, timeZone?: string): boolean {
  const schedule = parseCron(expr);
  if (timeZone === undefined) {
    return matches(
      schedule,
      date.getMinutes(),
      date.getHours(),
      date.getDate(),
      date.getMonth() + 1,
      date.getDay()
    );
  }
  const parts = tzParts(date, timeZone);
  return matches(
    schedule,
    parts.minute,
    parts.hour,
    parts.dayOfMonth,
    parts.month,
    parts.dayOfWeek
  );
}

/** Next run strictly after `from` (seconds truncated; throws past the cap). */
export function nextRun(
  expr: string,
  from: Date = new Date(),
  timeZone?: string
): Date {
  const schedule = parseCron(expr);
  const cursor = new Date(from.getTime());
  cursor.setSeconds(0, 0);
  cursor.setMinutes(cursor.getMinutes() + 1);
  // ~5 years of minutes; impossible schedules (e.g. Feb 30) throw instead
  // of looping forever.
  const cap = 525_600 * 5;
  for (let step = 0; step < cap; step += 1) {
    const parts =
      timeZone === undefined ? localParts(cursor) : tzParts(cursor, timeZone);
    if (
      matches(
        schedule,
        parts.minute,
        parts.hour,
        parts.dayOfMonth,
        parts.month,
        parts.dayOfWeek
      )
    ) {
      return new Date(cursor.getTime());
    }
    cursor.setMinutes(cursor.getMinutes() + 1);
  }
  throw new Error(`cron expression "${expr}" has no run within 5 years`);
}

// ---------------------------------------------------------------------------
// Time zones (Intl wall-clock; no date engine)
// ---------------------------------------------------------------------------

/** Wall-clock fields for cron matching. */
export interface CronWallClock {
  readonly minute: number;
  readonly hour: number;
  readonly dayOfMonth: number;
  readonly month: number;
  readonly dayOfWeek: number;
}

/** Local-time wall clock for `date`. */
export function localParts(date: Date): CronWallClock {
  return {
    minute: date.getMinutes(),
    hour: date.getHours(),
    dayOfMonth: date.getDate(),
    month: date.getMonth() + 1,
    dayOfWeek: date.getDay(),
  };
}

const WEEKDAYS: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const cached = formatters.get(timeZone);
  if (cached !== undefined) return cached;
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      minute: "numeric",
      hour: "numeric",
      hourCycle: "h23",
      day: "numeric",
      month: "numeric",
      weekday: "short",
    });
  } catch {
    throw new TypeError(`invalid timeZone "${timeZone}"`);
  }
  formatters.set(timeZone, formatter);
  return formatter;
}

/** Throw `TypeError` for unknown IANA zones (fail fast at scheduler boot). */
export function assertValidTimeZone(timeZone: string): void {
  formatterFor(timeZone);
}

/** Wall clock for `date` in `timeZone` (throws `TypeError` when unknown). */
export function tzParts(date: Date, timeZone: string): CronWallClock {
  const formatter = formatterFor(timeZone);
  let minute = 0;
  let hour = 0;
  let dayOfMonth = 1;
  let month = 1;
  let dayOfWeek = 0;
  for (const part of formatter.formatToParts(date)) {
    switch (part.type) {
      case "minute":
        minute = Number(part.value);
        break;
      case "hour":
        hour = Number(part.value) % 24;
        break;
      case "day":
        dayOfMonth = Number(part.value);
        break;
      case "month":
        month = Number(part.value);
        break;
      case "weekday": {
        const mapped = WEEKDAYS[part.value];
        if (mapped !== undefined) dayOfWeek = mapped;
        break;
      }
      default:
        break;
    }
  }
  return { minute, hour, dayOfMonth, month, dayOfWeek };
}
