// String-template rendering for mail bodies.
//
// M7 renders plain strings: `render: (data) => ...` returns a string. (The
// phase doc sketches JSX (`<WelcomeTemplate {...data} />`), but `react` is
// sealed to ui/client by the engine-seal gate, so JSX templates are future —
// this module is the seam they will plug into without changing `defineMail`'s
// signature.)

import { escapeHtml } from "@kwivajs/core";

const PLACEHOLDER =
  /\{\{\{\s*([A-Za-z0-9_.]+)\s*\}\}\}|\{\{\s*([A-Za-z0-9_.]+)\s*\}\}/g;

/** Options for {@link renderString}. */
export interface RenderStringOptions {
  /** Insert values verbatim instead of HTML-escaping them (trusted opt-in). */
  readonly raw?: boolean;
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
 * from `data`. Missing values render as an empty string; values are
 * HTML-escaped unless `{{{ key }}}` or `options.raw` marks them trusted.
 */
export function renderString(
  template: string,
  data: Record<string, unknown>,
  options: RenderStringOptions = {}
): string {
  return template.replace(
    PLACEHOLDER,
    (_match: string, rawKey: string | undefined, key: string | undefined) => {
      const value = resolvePath(data, rawKey ?? key ?? "");
      if (value === undefined || value === null) return "";
      const text = String(value);
      return rawKey !== undefined || options.raw === true
        ? text
        : escapeHtml(text);
    }
  );
}
