// Early-hints middleware: stage preload links as a `Link` header. Bun may
// emit a `103 Early Hints` interim response for staged Link headers when the
// runtime supports it, letting clients start fetching assets while the
// handler is still running. Entries are URLs; a value already formatted as a
// link (`<...>; rel=...`) is passed through unchanged.

import { defineMiddleware, type Middleware } from "./define-middleware";
import type { HttpContext } from "../pipeline/context";

export type EarlyHintsLinks = string[] | ((ctx: HttpContext) => string[]);

function formatLink(link: string): string {
  const value = link.trim();
  return value.startsWith("<") ? value : `<${value}>; rel=preload`;
}

/** Define an early-hints (preload Link header) middleware. */
export function earlyHints(links: EarlyHintsLinks): Middleware {
  return defineMiddleware((ctx, next) => {
    const resolved = typeof links === "function" ? links(ctx) : links;
    const header = resolved
      .map((link) => link.trim())
      .filter((link) => link !== "")
      .map(formatLink)
      .join(", ");
    if (header !== "") ctx.header("Link", header);
    return next();
  });
}
