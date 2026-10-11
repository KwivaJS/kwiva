// String-template rendering for mail bodies.
//
// M7 renders plain strings: `render: (data) => ...` returns a string. (The
// phase doc sketches JSX (`<WelcomeTemplate {...data} />`), but `react` is
// sealed to ui/client by the engine-seal gate, so JSX templates are future —
// this module is the seam they will plug into without changing `defineMail`'s
// signature.)

const PLACEHOLDER = /\{\{\s*([A-Za-z0-9_.]+)\s*\}\}/g;

/** Escape a value for interpolation into an HTML body. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function resolvePath(data: Record<string, unknown>, path: string): unknown {
  let current: unknown = data;
  for (const segment of path.split(".")) {
    if (typeof current !== "object" || current === null) return undefined;
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

/**
 * Render `template` by interpolating `{{ key }}` (dotted paths allowed)
 * from `data`. Missing values render as an empty string.
 */
export function renderString(
  template: string,
  data: Record<string, unknown>
): string {
  return template.replace(
    PLACEHOLDER,
    (_match: string, key: string): string => {
      const value = resolvePath(data, key);
      if (value === undefined || value === null) return "";
      return String(value);
    }
  );
}
