// defineMiddleware — pipeline step factory.
//
// `defineMiddleware(async (ctx, next) => ...)` — const name IS the identity;
// const names must end with `Middleware`. `next(extended)` proceeds with a
// merged context; returning a `Response` short-circuits. Post-`next()` logic
// is not supported — post-pass behavior belongs in `afterHandle` hooks.

import type { HttpContext } from "../pipeline/context";

export type MiddlewareNext = (extended?: Partial<HttpContext>) => unknown;

export type MiddlewareStep = (
  ctx: HttpContext,
  next: MiddlewareNext
) => unknown;

export interface Middleware {
  step: MiddlewareStep;
  /** Preflight handler flag (CORS): mount a synthetic OPTIONS route. */
  preflight?: boolean;
  /**
   * Post-pass hook: runs after the handler produced `ctx.response` (read it;
   * the engine appends it to the route's after-handle hooks at compile time).
   */
  after?: (ctx: HttpContext) => unknown;
  /**
   * Opt into wire-byte capture before body parsing (`rawBody()`). The engine
   * clones the request once and stores the bytes on `ctx.rawBody`.
   */
  rawBody?: { maxBytes?: number };
}

/** Define a middleware step (pre-pass; short-circuit via `Response`). */
export function defineMiddleware(step: MiddlewareStep): Middleware {
  return { step };
}

/** Resolve a middleware reference (object or registry name). */
export function resolveMiddleware(
  registry: Map<string, Middleware>,
  ref: Middleware | string
): Middleware {
  if (typeof ref !== "string") return ref;
  const found = registry.get(ref);
  if (found === undefined) throw new Error(`unknown middleware "${ref}"`);
  return found;
}
