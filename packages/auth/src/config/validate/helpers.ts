// Shared validation primitives for the auth config section.
//
// Hand-written on purpose: valibot stays sealed to core/http. Every helper
// throws a TypeError naming the exact path, so a bad config fails at boot
// with an actionable message instead of silently doing nothing.

/** Throw an invalid-config TypeError with path, expectation and actual. */
export function fail(path: string, expected: string, actual: unknown): never {
  throw new TypeError(
    `invalid auth config: ${path} must be ${expected}, got ${String(actual)}`
  );
}

/** Reject keys the section does not know (typo protection). */
export function assertKnownKeys(
  record: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  path: string
): void {
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) {
      fail(
        path === "" ? key : `${path}.${key}`,
        `a known key (${[...allowed].sort().join(", ")})`,
        key
      );
    }
  }
}

/** Fail when a removed key is still present, pointing at its replacement. */
export function assertRemoved(
  record: Record<string, unknown>,
  removed: Record<string, string>,
  path: string
): void {
  for (const [key, replacement] of Object.entries(removed)) {
    if (record[key] !== undefined) {
      const at = path === "" ? key : `${path}.${key}`;
      fail(at, `removed (${replacement})`, record[key]);
    }
  }
}

export function checkBoolean(value: unknown, path: string): void {
  if (value !== undefined && typeof value !== "boolean") {
    fail(path, "a boolean", value);
  }
}

export function checkString(value: unknown, path: string): void {
  if (value !== undefined && typeof value !== "string") {
    fail(path, "a string", value);
  }
}

export function checkNonEmptyString(value: unknown, path: string): void {
  if (value === undefined) return;
  if (typeof value !== "string" || value === "") {
    fail(path, "a non-empty string", value);
  }
}

export function checkPositiveInt(value: unknown, path: string): void {
  if (value === undefined) return;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    fail(path, "an integer >= 1", value);
  }
}

export function checkPositiveNumber(value: unknown, path: string): void {
  if (value === undefined) return;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    fail(path, "a number > 0", value);
  }
}

export function checkStringArray(value: unknown, path: string): void {
  if (value === undefined) return;
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    fail(path, "an array of strings", value);
  }
}

/** A record, or undefined; fails for anything else. */
export function checkRecord(
  value: unknown,
  path: string
): Record<string, unknown> | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail(path, "an object", value);
  }
  return value as Record<string, unknown>;
}
