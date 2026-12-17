// Raw-body capture (W4-04, ADR-0145).
//
// Opt-in per route: `rawBody()` marks the route at compile time, and the
// engine clones the request BEFORE body parsing and buffers the wire bytes
// once. The original request still feeds validation and the handler, so the
// stream is never read twice; routes without this middleware pay nothing.
//
// Size cap: `maxBytes` (default 1 MiB) is enforced against Content-Length
// before buffering and against the captured byte length after; over the cap
// answers 413 instead of buffering an unbounded body.

import type { HttpContext } from "../pipeline/context";
import { defineMiddleware, type Middleware } from "./define-middleware";

/** Default capture cap (one MiB). */
export const DEFAULT_RAW_BODY_LIMIT = 1024 * 1024;

export interface RawBodyOptions {
  /** Maximum captured bytes (default 1 MiB). */
  maxBytes?: number;
}

/**
 * Capture the request wire bytes on `ctx.rawBody`. The middleware step is a
 * passthrough; the marker is what the engine reads at mount/parse time.
 */
export function rawBody(options: RawBodyOptions = {}): Middleware {
  const middleware = defineMiddleware((_ctx, next) => next());
  middleware.rawBody = {
    maxBytes: options.maxBytes ?? DEFAULT_RAW_BODY_LIMIT,
  };
  return middleware;
}

/** The captured wire bytes, when the route opted into `rawBody()`. */
export function rawBodyOf(ctx: HttpContext): Uint8Array | undefined {
  return ctx.rawBody;
}

/** The captured wire bytes decoded as UTF-8 text. */
export function rawBodyText(ctx: HttpContext): string | undefined {
  const bytes = ctx.rawBody;
  return bytes === undefined ? undefined : new TextDecoder().decode(bytes);
}
