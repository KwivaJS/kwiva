// Free-function twins of `ctx.redirect` (ADR-0023). They read the ambient
// Request scope established by the pipeline, so handlers can use Laravel-style
// `redirect("/home")` without threading `ctx` through every call.

import { KwivaError, request } from "@kwivajs/core";

function requireRequest(): Request {
  const current = request();
  if (current === undefined) {
    throw new KwivaError(
      "INTERNAL",
      "redirect() requires an active request scope"
    );
  }
  return current;
}

/** Redirect to an absolute or root-relative path. */
export function redirect(path: string, status = 302): Response {
  requireRequest();
  return new Response(null, { status, headers: { location: path } });
}

/**
 * Redirect to the previous URL (Referer), or `fallback` when absent — the
 * twin of Laravel's `back()`.
 */
export function back(fallback = "/", status = 302): Response {
  const current = requireRequest();
  const target = current.headers.get("referer") ?? fallback;
  return new Response(null, { status, headers: { location: target } });
}

/** Redirect to an external URL (no same-origin validation). */
export function away(url: string, status = 302): Response {
  requireRequest();
  return new Response(null, { status, headers: { location: url } });
}
