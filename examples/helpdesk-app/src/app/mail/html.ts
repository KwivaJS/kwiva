// Mail templates are raw email-safe HTML (no markdown). `renderString`
// escapes `{{ key }}` values, so this helper only normalizes non-strings;
// pre-rendered markup must use `{{{ key }}}`.

/** Normalize template data: objects become JSON, everything else passes through. */
export function mailData(
  data: Record<string, unknown>
): Record<string, unknown> {
  const normalized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    normalized[key] =
      typeof value === "object" && value !== null
        ? JSON.stringify(value)
        : value;
  }
  return normalized;
}
