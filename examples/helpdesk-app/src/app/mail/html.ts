import { escapeHtml } from "@kwiva/core";

// Mail templates are raw email-safe HTML (no markdown). Values are escaped
// before `renderString` interpolates them into the template so user-supplied
// ticket text cannot inject markup.
export function mailData(
  data: Record<string, unknown>
): Record<string, unknown> {
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (typeof value === "string") safe[key] = escapeHtml(value);
    else if (typeof value === "object" && value !== null) {
      safe[key] = escapeHtml(JSON.stringify(value));
    } else {
      safe[key] = value;
    }
  }
  return safe;
}
