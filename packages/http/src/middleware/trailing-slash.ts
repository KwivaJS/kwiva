// Trailing-slash middleware: canonicalize the pathname by trimming or adding
// a final slash, redirecting with the query string (and hash) preserved.

import { defineMiddleware, type Middleware } from "./define-middleware";

export interface TrailingSlashOptions {
  /** `trim` removes a final slash, `add` appends one (default trim). */
  mode?: "trim" | "add";
  /** Redirect status (default 308, which preserves the method). */
  status?: number;
}

function redirectTo(url: URL, pathname: string, status: number): Response {
  return new Response(null, {
    status,
    headers: { location: `${pathname}${url.search}${url.hash}` },
  });
}

/** Define a trailing-slash canonicalization middleware. */
export function trailingSlash(options: TrailingSlashOptions = {}): Middleware {
  const mode = options.mode ?? "trim";
  const status = options.status ?? 308;
  return defineMiddleware((ctx, next) => {
    const url = new URL(ctx.request.url);
    const { pathname } = url;
    if (mode === "trim" && pathname !== "/" && pathname.endsWith("/")) {
      return redirectTo(url, pathname.slice(0, -1), status);
    }
    if (mode === "add" && !pathname.endsWith("/")) {
      return redirectTo(url, `${pathname}/`, status);
    }
    return next();
  });
}
