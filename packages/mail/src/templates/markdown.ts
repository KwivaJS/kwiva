// Markdown mail rendering — interpolate `{{ key }}` first (see `string.ts`),
// then convert to HTML with the sealed `marked` engine.

import { marked } from "marked";

import { renderString } from "./string";

/** Convert a markdown string to HTML. */
export function markdownToHtml(source: string): string {
  return marked.parse(source, { async: false, breaks: true }) as string;
}

/** Interpolate `{{ key }}` from `data`, then convert to HTML. */
export function renderMarkdown(
  template: string,
  data: Record<string, unknown>
): string {
  return markdownToHtml(renderString(template, data));
}
