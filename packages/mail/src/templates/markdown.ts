// Markdown mail rendering — interpolate `{{ key }}` first (see `string.ts`),
// then convert to HTML with the sealed `marked` engine and sanitize the result.

import { Marked } from "marked";

import { sanitizeHtml } from "./sanitize";
import { renderString, type RenderStringOptions } from "./string";

// A dedicated instance (never the shared global). Raw HTML stays available so
// the framework's mail components compose, and every result is sanitized below
// while interpolated values are escaped before conversion.
const marked = new Marked({ async: false, breaks: true, gfm: true });

/** Convert a markdown string to sanitized HTML. */
export function markdownToHtml(source: string): string {
  return sanitizeHtml(marked.parse(source, { async: false }));
}

/** Interpolate `{{ key }}` from `data`, then convert to sanitized HTML. */
export function renderMarkdown(
  template: string,
  data: Record<string, unknown>,
  options: RenderStringOptions = {}
): string {
  return markdownToHtml(renderString(template, data, options));
}
