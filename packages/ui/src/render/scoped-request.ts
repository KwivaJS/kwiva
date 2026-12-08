// Staged response headers for the route renderer.
//
// Middleware, layout/page code and hooks can stage headers on the request
// context (`ctx.header` / `ctx.setHeaders`) before any response exists; the
// renderer applies them to every result (documents, envelopes, redirects,
// short-circuits). `set-cookie` and `vary` accumulate, everything else is
// last-write-wins.

import type { HttpContext } from "@kwiva/http";

/** Merge staged headers onto a response (clone: responses may be immutable). */
function applyStaged(
  staged: ReadonlyMap<string, readonly string[]>,
  response: Response
): Response {
  if (staged.size === 0) return response;
  const headers = new Headers(response.headers);
  for (const [name, values] of staged) {
    if (values.length === 1) headers.set(name, values[0] as string);
    else for (const value of values) headers.append(name, value);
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
  return {
    ctx: {
      ...ctx,
      header: stage,
      setHeaders: (headers: Record<string, string>) => {
        for (const [name, value] of Object.entries(headers)) stage(name, value);
      },
    } as HttpContext,
    apply: (response: Response) => applyStaged(staged, response),
  };
}
