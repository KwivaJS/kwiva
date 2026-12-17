// Redaction: recursively replace values whose key contains a configured
// fragment. Runs before hashing, so a secret never reaches the store or the
// chain; `[REDACTED]` keeps the shape visible in the Panel diff viewer.

export const DEFAULT_REDACT_KEYS = Object.freeze([
  "password",
  "token",
  "secret",
] as const);

export const REDACTED = "[REDACTED]";

function shouldRedact(key: string, keys: readonly string[]): boolean {
  const lower = key.toLowerCase();
  return keys.some((needle) => lower.includes(needle.toLowerCase()));
}

/** Deep-copy `value`, replacing matching keys; Dates and scalars pass through. */
export function redactValue(
  value: unknown,
  keys: readonly string[] = DEFAULT_REDACT_KEYS
): unknown {
  if (Array.isArray(value)) return value.map((item) => redactValue(item, keys));
  if (value instanceof Date || value === null || typeof value !== "object") {
    return value;
  }
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    out[key] = shouldRedact(key, keys) ? REDACTED : redactValue(item, keys);
  }
  return out;
}
