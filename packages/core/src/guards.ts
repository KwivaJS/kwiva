// Type guards — the single home for shared runtime narrowing helpers.

/** True when `value` is a non-null, non-array object (`Record`-like). */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
