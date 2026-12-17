// Error boundary — every thrown value normalizes to the one `ErrorBody`
// contract, and router misses render their own responses here.

import type { HttpContext } from "../pipeline/context";
import { applyHeaders } from "../pipeline/headers";
import { error, toErrorResponse } from "../pipeline/error-map";

/** Contract 404 (unknown path). */
export function notFound(): Response {
  return error("NOT_FOUND", "Not found");
}

/** 405 with the `Allow` header for the methods registered on the path. */
export function methodNotAllowed(allowed: readonly string[]): Response {
  return Response.json(
    {
      error: {
        code: "METHOD_NOT_ALLOWED",
        message: "Method not allowed",
      },
    },
    { status: 405, headers: { allow: allowed.join(", ") } }
  );
}

/**
 * Map any thrown value to a response. A thrown `Response` is an intentional
 * result and passes through untouched; everything else goes through the
 * contract and keeps staged headers when a context exists.
 */
export function errorResponse(
  thrown: unknown,
  ctx?: HttpContext,
  requestId?: string
): Response {
  if (thrown instanceof Response) return thrown;
  const response = toErrorResponse(thrown, requestId);
  return ctx === undefined ? response : applyHeaders(ctx, response);
}
