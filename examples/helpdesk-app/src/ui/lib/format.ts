// Deterministic display helpers. Locale and time zone are pinned so the
// server-rendered markup and the hydrated markup always agree.

const DATE = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

const DATE_TIME = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
});

/** Shorten an opaque id for display: `cm3k9x2a10000...` -> `cm3k9x`. */
export function shortId(value: string, length = 6): string {
  return value.length <= length ? value : value.slice(0, length);
}

/** Monogram initials from a name, email or opaque id. */
export function initials(value: string): string {
  const source = value.includes("@") ? (value.split("@")[0] ?? value) : value;
  const parts = source.split(/[^a-zA-Z0-9]+/).filter((part) => part !== "");
  const first = parts[0]?.charAt(0) ?? source.charAt(0);
  const second = parts[1]?.charAt(0) ?? "";
  const result = `${first}${second}`.toUpperCase();
  return result === "" ? "?" : result;
}

/** Absolute date: `Dec 10, 2026` (UTC). Falls back to the raw value. */
export function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : DATE.format(date);
}

/** Absolute date + time: `Dec 10, 2026, 3:24 PM UTC`. */
export function formatDateTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : DATE_TIME.format(date);
}

/** Human-readable byte size: `1.4 KB`. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"] as const;
  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );
  const value = bytes / 1024 ** exponent;
  const rounded = exponent === 0 ? String(value) : value.toFixed(1);
  return `${rounded} ${units[exponent]}`;
}

/** `ticket.status_changed` -> `Ticket status changed`. */
export function humanizeAction(action: string): string {
  const words = action.replace(/[._-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** `1 ticket` / `3 tickets`. */
export function pluralize(
  count: number,
  singular: string,
  plural = `${singular}s`
): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
