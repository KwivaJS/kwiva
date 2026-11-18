// HTML escaping — the single home for escaping values interpolated into an
// HTML document or fragment (titles, attributes, mail bodies/components).
//
// `escapeHtml` is a pure string transform; ui and mail both consume it so the
// escaping rules stay identical across the framework.

/** Escape a value for interpolation into HTML (text or attribute context). */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
