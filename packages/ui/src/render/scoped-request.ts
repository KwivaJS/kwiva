// Staged response headers for the route renderer.
//
// Middleware, layout/page code and hooks can stage headers on the request
// context (`ctx.header` / `ctx.setHeaders`) before any response exists; the
// renderer applies them to every result (documents, envelopes, redirects,
// short-circuits). `set-cookie` and `vary` accumulate, everything else is
// last-write-wins.

import type { HttpContext } from "@kwivajs/http";

/** Merge staged headers onto a response (clone: responses may be immutable). */
function applyStaged(
  staged: ReadonlyMap<string, readonly string[]>,
  response: Response
): Response {
  if (staged.size === 0) return response;
  const headers = new Headers(response.headers);
  for (const [name, values] of staged) {
    // Cookie and negotiation headers are list-valued: append so upstream
    // values (a proxy's `vary`, another cookie) survive instead of being
    // replaced by a single staged value.
    if (name === "set-cookie" || name === "vary") {
      for (const value of values) headers.append(name, value);
    } else {
      headers.set(name, values[0] as string);
    }
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/** Capture staged headers for a render; `apply` puts them on any response. */
export function scopedRequest(ctx: HttpContext): {
  ctx: HttpContext;
  apply: (response: Response) => Response;
} {
  const staged = new Map<string, string[]>();
  const stage = (name: string, value: string): void => {
    const key = name.toLowerCase();
    const values = staged.get(key) ?? [];
    staged.set(
      key,
      key === "set-cookie" || key === "vary" ? [...values, value] : [value]
    );
  };
  // Keep `ctx` as the prototype: a spread would copy own properties only and
  // silently drop the engine's prototype members (`headers`, `cookies`,
  // `json`, `redirect`, `waitUntil`, …) from every page middleware and load.
  const scoped = Object.create(ctx) as HttpContext;
  scoped.header = stage;
  scoped.setHeaders = (headers: Record<string, string>): void => {
    for (const [name, value] of Object.entries(headers)) stage(name, value);
  };
  return {
    ctx: scoped,
    apply: (response: Response) => applyStaged(staged, response),
  };
}

/** Pathname and full URL (pathname + search) of the current request. */
export function requestUrlOf(ctx: HttpContext): {
  pathname: string;
  url: string;
} {
  const parsed = new URL(ctx.request.url);
  return {
    pathname: parsed.pathname,
    url: `${parsed.pathname}${parsed.search}`,
  };
}
