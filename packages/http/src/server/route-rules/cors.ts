// CORS route rule: the same headers the CORS middleware stages, applied
// declaratively per pattern. OPTIONS short-circuits with a 204 preflight.

import type { HttpContext } from "../../pipeline/context";
import type { CorsOptions } from "../../middleware/cors";

const DEFAULT_METHODS = [
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "QUERY",
  "OPTIONS",
];
const DEFAULT_HEADERS = ["content-type", "authorization", "x-csrf-token"];

function resolveOrigin(
  options: CorsOptions,
  origin: string
): string | undefined {
  const allowed = options.origin ?? "*";
  if (typeof allowed === "function") return allowed(origin);
  if (allowed === "*") return options.credentials === true ? origin : "*";
  if (Array.isArray(allowed)) {
    return allowed.includes(origin) ? origin : undefined;
  }
  return allowed === origin ? origin : undefined;
}

/**
 * Stage CORS headers on `ctx`; returns the 204 preflight for OPTIONS.
 * `true` uses permissive defaults, `false`/undefined does nothing.
 */
export function applyCorsRule(
  ctx: HttpContext,
  rule: boolean | CorsOptions | undefined
): Response | undefined {
  if (rule === undefined || rule === false) return undefined;
  const options: CorsOptions = rule === true ? {} : rule;
  const origin = ctx.request.headers.get("origin") ?? "";
  const allowed = resolveOrigin(options, origin);
  ctx.header("Vary", "Origin");
  if (allowed !== undefined && allowed !== "") {
    ctx.header("Access-Control-Allow-Origin", allowed);
    if (options.credentials === true) {
      ctx.header("Access-Control-Allow-Credentials", "true");
    }
  }
  if (options.expose !== undefined && options.expose.length > 0) {
    ctx.header("Access-Control-Expose-Headers", options.expose.join(", "));
  }
  if (ctx.request.method.toUpperCase() !== "OPTIONS") return undefined;
  ctx.header(
    "Access-Control-Allow-Methods",
    (options.methods ?? DEFAULT_METHODS).join(", ")
  );
  ctx.header(
    "Access-Control-Allow-Headers",
    (options.headers ?? DEFAULT_HEADERS).join(", ")
  );
  if (options.maxAge !== undefined) {
    ctx.header("Access-Control-Max-Age", String(options.maxAge));
  }
  return new Response(null, { status: 204 });
}
