// Markdown mail rendering — string-based mail components (Laravel's
// `mail::button|panel|table`, without JSX: `react` is sealed to ui/client).
//
// `renderMarkdown` interpolates `{{ key }}` first (see `templates.ts`), then
// converts to HTML with the sealed `marked` engine. Components emit
// table-based, email-safe HTML.

import { marked } from "marked";

import { escapeHtml, renderString } from "./templates";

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

/** Email-safe call-to-action button. */
export function mailButton(options: { text: string; url: string }): string {
  const text = escapeHtml(options.text);
  const url = escapeHtml(options.url);
  return (
    `<table role="presentation" cellspacing="0" cellpadding="0"><tr><td>` +
    `<a href="${url}" style="display:inline-block;padding:10px 20px;` +
    `background-color:#3869d4;color:#ffffff;text-decoration:none;` +
    `border-radius:4px;">${text}</a></td></tr></table>`
  );
}

/** Email-safe highlighted panel. */
export function mailPanel(content: string): string {
  return (
    `<table role="presentation" cellspacing="0" cellpadding="0" width="100%">` +
    `<tr><td style="padding:12px;background-color:#f4f4f4;` +
    `border-left:4px solid #3869d4;">${content}</td></tr></table>`
  );
}

/** Email-safe data table (headers + rows are escaped). */
export function mailTable(headers: string[], rows: string[][]): string {
  const head = headers.map((cell) => `<th>${escapeHtml(cell)}</th>`).join("");
  const body = rows
    .map(
      (row) =>
        `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`
    )
    .join("");
  return (
    `<table role="presentation" cellspacing="0" cellpadding="6">` +
    `<thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`
  );
}
