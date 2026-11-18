// Time zones (Intl wall-clock; no date engine) (M6, batch 6.2).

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
