// CORS middleware — permissive by default, origin allow-list or predicate
// when configured. OPTIONS preflight short-circuits with 204; real responses
// carry the headers via the pipeline finalizer (`ctx.header`).

import { defineMiddleware, type Middleware } from "./define-middleware";

export interface CorsOptions {
  /** Allowed origin(s): `"*"`, exact strings, or a predicate. */
  origin?: string | string[] | ((origin: string) => string | undefined);
  methods?: string[];
  headers?: string[];
  expose?: string[];
  credentials?: boolean;
  maxAge?: number;
}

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
  if (Array.isArray(allowed))
    return allowed.includes(origin) ? origin : undefined;
  return allowed === origin ? origin : undefined;
}

/** Define a CORS middleware. */
export function cors(options: CorsOptions = {}): Middleware {
  const middleware = defineMiddleware((ctx, next) => {
    const origin = ctx.headers["origin"] ?? "";
    const allowed = resolveOrigin(options, origin);
    ctx.header("Vary", "Origin");
    if (allowed !== undefined && allowed !== "") {
      ctx.header("Access-Control-Allow-Origin", allowed);
      if (options.credentials === true)
        ctx.header("Access-Control-Allow-Credentials", "true");
    }
    if (options.expose !== undefined && options.expose.length > 0)
      ctx.header("Access-Control-Expose-Headers", options.expose.join(", "));
    if (ctx.request.method.toUpperCase() === "OPTIONS") {
      ctx.header(
        "Access-Control-Allow-Methods",
        (options.methods ?? DEFAULT_METHODS).join(", ")
      );
      ctx.header(
        "Access-Control-Allow-Headers",
        (options.headers ?? DEFAULT_HEADERS).join(", ")
      );
      if (options.maxAge !== undefined)
        ctx.header("Access-Control-Max-Age", String(options.maxAge));
      return new Response(null, { status: 204 });
    }
    return next();
  });
  middleware.preflight = true;
  return middleware;
}
