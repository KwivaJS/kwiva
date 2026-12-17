// Shared middleware runner and resolver pass. The compiled HTTP chain uses
// `runChain` (`./chain`); these are the context-based variants kept for the
// handle-phase compiler and any engine consumer that runs middleware against
// an already-built context.

import { KwivaError } from "@kwivajs/core";

import type { Middleware } from "../middleware/define-middleware";
import type { HttpContext } from "../pipeline/context";
import { applyHeaders } from "../pipeline/headers";
import { CONTINUE } from "./chain";

/** Run the middleware pre-pass; returns a Response to short-circuit or null. */
export async function runMiddleware(
  steps: Middleware[],
  ctx: HttpContext
): Promise<Response | null> {
  for (const middleware of steps) {
    let continued = false;
    const result = await middleware.step(ctx, (extended) => {
      continued = true;
      if (extended !== undefined && typeof extended === "object") {
        Object.assign(ctx, extended);
      }
      return CONTINUE as unknown;
    });
    if (result instanceof Response) return applyHeaders(ctx, result);
    if (!continued) {
      throw new KwivaError(
        "INTERNAL",
        "middleware returned without calling next() or producing a Response"
      );
    }
  }
  return null;
}

/** Run per-request app resolvers into the ctx bag. */
export async function applyResolvers(
  kwiva: HttpContext,
  resolvers: Array<[string, unknown]> | undefined
): Promise<void> {
  if (resolvers === undefined) return;
  const bag = kwiva as unknown as Record<string, unknown>;
  for (const [key, resolver] of resolvers) {
    const fn = resolver as (ctx: HttpContext) => unknown;
    bag[key] = await fn(kwiva);
  }
}
