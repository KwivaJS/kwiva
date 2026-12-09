// Conservative HTML sanitizer for markdown-derived mail HTML.
//
// Markdown lets raw HTML through, so template output is untrusted even after
// interpolation is escaped. This removes active-content elements, inline event
// handlers, and dangerous URL schemes while leaving ordinary formatting,
// tables, links, and inline styles intact for email clients.

const BLOCKED_ELEMENTS =
  "script|style|iframe|object|embed|form|input|button|textarea|select|option|meta|link|base|svg|math";

const PAIRED_ELEMENTS = new RegExp(
  `<(${BLOCKED_ELEMENTS})\\b[^>]*>[\\s\\S]*?<\\/\\1\\s*>`,
  "gi"
);
const ANY_BLOCKED_TAG = new RegExp(
  `<\\/?(?:${BLOCKED_ELEMENTS})\\b[^>]*>`,
  "gi"
);
const EVENT_HANDLER = /\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const DANGEROUS_URL =
  /\s(href|src|xlink:href|action|formaction)\s*=\s*(?:"\s*(?:javascript|vbscript|data):[^"]*"|'\s*(?:javascript|vbscript|data):[^']*'|(?:javascript|vbscript|data):[^\s>]*)/gi;
const COMMENT = /<!--[\s\S]*?-->/g;

/** Strip active content from an HTML fragment (best-effort allowlist). */
export function sanitizeHtml(html: string): string {
  return html
    .replace(COMMENT, "")
    .replace(PAIRED_ELEMENTS, "")
    .replace(ANY_BLOCKED_TAG, "")
    .replace(EVENT_HANDLER, "")
    .replace(DANGEROUS_URL, ' $1="#"');
}
