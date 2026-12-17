// Middleware chain runner — the pre-pass compiled once per route and executed
// with ONE `next` closure per request (not one per middleware). Semantics are
// the documented Kwiva contract: `next(extension)` merges into the context and
// continues; returning a `Response` short-circuits; neither is a programming
// error naming the position.

import { KwivaError } from "@kwivajs/core";

import type { Middleware } from "../middleware/define-middleware";
import type { HttpContext } from "../pipeline/context";
import { isThenable } from "./fast-path";

/** Sentinel returned by `next()` so a middleware can `return next()`. */
export const CONTINUE = Symbol.for("kwiva.continue");

/**
 * Run `steps` in order against `ctx`. Returns the short-circuiting `Response`
 * or null when the whole chain continued.
 */
export async function runChain(
  steps: readonly Middleware[],
  ctx: HttpContext
): Promise<Response | null> {
  let index = 0;
  let continued = false;
  const next = (extended?: Partial<HttpContext>): unknown => {
    continued = true;
    if (extended !== undefined && typeof extended === "object") {
      Object.assign(ctx, extended);
    }
    return CONTINUE;
  };
  while (index < steps.length) {
    continued = false;
    const step = steps[index++] as Middleware;
    const pending = step.step(ctx, next);
    // Sync middleware settle without a microtask; thenables still await.
    const result = isThenable(pending) ? await pending : pending;
    if (result instanceof Response) return result;
    if (!continued) {
      throw new KwivaError(
        "INTERNAL",
        `middleware at position ${index - 1} returned without calling next() or producing a Response`
      );
    }
  }
  return null;
}
