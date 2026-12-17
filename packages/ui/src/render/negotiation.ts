// Content negotiation for the route pipeline.

import type { HttpContext } from "@kwivajs/http";

/**
 * True when the client asked for the JSON envelope instead of a document.
 * Parses the media ranges so q=0 refusals and vendor `+json` types behave.
 */
export function wantsJson(ctx: HttpContext): boolean {
  const accept = ctx.request.headers.get("accept");
  if (accept === null || accept.trim() === "") return false;
  for (const part of accept.split(",")) {
    const [rawType, ...params] = part.trim().split(";");
    const quality = params.reduce((value, param) => {
      const [key, raw] = param.split("=");
      return key?.trim().toLowerCase() === "q" && raw !== undefined
        ? Number(raw)
        : value;
    }, 1);
    if (!(quality > 0)) continue;
    const media = rawType?.trim().toLowerCase() ?? "";
    if (media === "application/json" || media.endsWith("+json")) return true;
  }
  return false;
}
