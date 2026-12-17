// Fast path for a route with no middleware, validation, contract hooks,
// bindings, resolvers, permission, state or decoration. It keeps `dispatch`'s
// contract (same error boundary, same ambient scopes) but skips every phase
// the route cannot use: match → minimal context → handler → shaped response.
//
// The entry function is deliberately not `async`: it sets the request up
// synchronously and returns the promise produced by the ambient-scope chain,
// so a plain request pays for no extra async frame or continuation.

import {
  provideConfig,
  runWithAfterResponse,
  runWithContext,
  runWithRequest,
  type QueryValues,
} from "@kwivajs/core";

import type { HttpContext, HttpInput } from "../pipeline/context";
import { paramsOf } from "../pipeline/context";
import { applyHeaders } from "../pipeline/headers";
import { toSSEResponse } from "../stream";
import { readBody } from "./body";
import { createHttpContext, queryOf } from "./context";
import { errorResponse } from "./errors";
import { toResponse } from "./responses";
import type { CompiledRoute, DispatchOptions } from "./pipeline";

/** True for async iterables (streamed as SSE by default). */
export function isAsyncIterable(
  value: unknown
): value is AsyncIterable<unknown> {
  return (
    value !== null &&
    (typeof value === "object" || typeof value === "function") &&
    typeof (value as AsyncIterable<unknown>)[Symbol.asyncIterator] ===
      "function"
  );
}

/** True for promises and any thenable (query builders included). */
export function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    value !== null &&
    (typeof value === "object" || typeof value === "function") &&
    typeof (value as { then?: unknown }).then === "function"
  );
}

/** Minimal shaping: no contract transform, output schema or after hooks. */
function shapePlain(ctx: HttpContext, result: unknown): Response {
  if (result instanceof Response) return applyHeaders(ctx, result);
  if (isAsyncIterable(result)) return applyHeaders(ctx, toSSEResponse(result));
  return applyHeaders(ctx, toResponse(result));
}

/** One error boundary for the compact path (mirrors `dispatch`). */
function plainError(
  thrown: unknown,
  request: Request,
  ctx?: HttpContext
): Response {
  if (thrown instanceof Response) return thrown;
  const requestId =
    request.headers.get("x-request-id") ??
    (thrown as { requestId?: string }).requestId;
  return errorResponse(thrown, ctx, requestId ?? undefined);
}

/** Shape inside the request scope, mapping a shaping throw to the contract. */
function guardedShape(
  ctx: HttpContext,
  request: Request,
  value: unknown
): Response {
  try {
    return shapePlain(ctx, value);
  } catch (thrown) {
    return plainError(thrown, request, ctx);
  }
}

/** Bodyless requests: build the context and run the scope chain directly. */
function runPlain(
  route: CompiledRoute,
  request: Request,
  params: Record<string, string>,
  query: QueryValues,
  body: unknown,
  options: DispatchOptions
): Promise<Response | undefined> {
  let ctx: HttpContext | undefined;
  try {
    const input: HttpInput = {
      params: paramsOf(params),
      query,
      body: body === undefined ? null : body,
    };
    ctx = createHttpContext({
      request,
      app: route.app,
      params,
      query,
      body,
      input,
      server: options.server,
    });
    const active = ctx;
    return provideConfig(route.app.config, () =>
      runWithRequest(request, () =>
        runWithContext(route.app, () =>
          runWithAfterResponse(() => {
            try {
              const handler = route.definition.handler;
              if (handler === undefined) return shapePlain(active, undefined);
              const result = handler(active);
              // A sync result skips one await (and one async-context hop);
              // rejections and shaping throws still become the contract.
              return isThenable(result)
                ? Promise.resolve(result).then(
                    (value) => guardedShape(active, request, value),
                    (thrown) => plainError(thrown, request, active)
                  )
                : shapePlain(active, result);
            } catch (thrown) {
              return plainError(thrown, request, active);
            }
          })
        )
      )
    );
  } catch (thrown) {
    return Promise.resolve(plainError(thrown, request, ctx));
  }
}

/** Execute a plain route through the compact pipeline. */
export function dispatchPlain(
  route: CompiledRoute,
  request: Request,
  params: Record<string, string>,
  search: string,
  options: DispatchOptions
): Promise<Response | undefined> {
  try {
    const query = queryOf(search);
    if (request.body === null) {
      return runPlain(route, request, params, query, undefined, options);
    }
    return readBody(request).then((body) =>
      runPlain(route, request, params, query, body, options)
    );
  } catch (thrown) {
    return Promise.resolve(plainError(thrown, request));
  }
}
