// CSRF middleware — double-submit cookie pattern: a token cookie is issued on
// safe requests and must be echoed in a header (or body/query field) on
// unsafe ones. Stateless (no server session required).

import { KwivaError } from "@kwivajs/core";
import { defineMiddleware, type Middleware } from "./define-middleware";
import type { HttpContext } from "../pipeline/context";

const SAFE = ["GET", "HEAD", "OPTIONS"];

export interface CsrfOptions {
  /** Cookie holding the issued token. */
  cookie?: string;
  /** Header the client echoes the token in. */
  header?: string;
  /** Fallback form/query field name. */
  field?: string;
  /** Path prefixes exempt from the check (e.g. webhooks). */
  exempt?: string[];
  /** `SameSite` for the issued cookie. */
  sameSite?: "Strict" | "Lax" | "None";
}

function tokenOf(ctx: HttpContext, options: CsrfOptions): string {
  const cookie = options.cookie ?? "csrf_token";
  const existing = ctx.cookies[cookie];
  if (existing !== undefined && existing !== "") return existing;
  const issued = crypto.randomUUID().replace(/-/g, "");
  ctx.header(
    "Set-Cookie",
    `${cookie}=${issued}; Path=/; SameSite=${options.sameSite ?? "Lax"}`
  );
  return issued;
}

function presentedOf(
  ctx: HttpContext,
  options: CsrfOptions
): string | undefined {
  const header = options.header ?? "x-csrf-token";
  const fromHeader = ctx.headers[header];
  if (fromHeader !== undefined) return fromHeader;
  const field = options.field ?? "_token";
  const fromQuery = ctx.query[field];
  if (typeof fromQuery === "string") return fromQuery;
  const body = ctx.body as Record<string, unknown> | undefined;
  return body !== null && typeof body === "object"
    ? (body[field] as string | undefined)
    : undefined;
}

/** Define a CSRF middleware (double-submit cookie). */
export function csrf(options: CsrfOptions = {}): Middleware {
  return defineMiddleware((ctx, next) => {
    if (SAFE.includes(ctx.request.method.toUpperCase())) {
      tokenOf(ctx, options);
      return next();
    }
    const path = new URL(ctx.request.url).pathname;
    if ((options.exempt ?? []).some((prefix) => path.startsWith(prefix)))
      return next();
    const expected = ctx.cookies[options.cookie ?? "csrf_token"];
    const presented = presentedOf(ctx, options);
    if (
      expected === undefined ||
      presented === undefined ||
      expected !== presented
    )
      throw new KwivaError("FORBIDDEN", "CSRF token mismatch");
    return next();
  });
}
