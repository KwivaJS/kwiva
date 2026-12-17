// Request-id middleware: accept the inbound correlation id (or mint one),
// echo it on the response, and expose it as `ctx.requestId` for logging and
// error responses.

import { defineMiddleware, type Middleware } from "./define-middleware";

export interface RequestIdOptions {
  /** Header carrying the id, both inbound and echoed (default x-request-id). */
  header?: string;
  /** Factory used when the request carries no id (default random UUID). */
  generate?: () => string;
}

/** Define a request-id middleware. */
export function requestId(options: RequestIdOptions = {}): Middleware {
  const header = options.header ?? "x-request-id";
  const key = header.toLowerCase();
  const generate = options.generate ?? (() => crypto.randomUUID());
  return defineMiddleware((ctx, next) => {
    const incoming =
      ctx.request.headers.get(header) ?? ctx.headers[key] ?? undefined;
    const id =
      incoming !== undefined && incoming !== "" ? incoming : generate();
    ctx.header(header, id);
    return next({ requestId: id });
  });
}
