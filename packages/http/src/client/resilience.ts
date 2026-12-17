// Opt-in resilience wrappers for the outbound HTTP client (ADR-0146).
//
// The request builder is untouched: wrapping returns the same chainable
// `PendingRequest` shape, but every terminal call (json/text/raw) runs inside
// the installed circuit breaker and/or bulkhead. The breaker sits outside the
// bulkhead so an open circuit fails fast without consuming a concurrency slot.

import type { Bulkhead, CircuitBreaker } from "@kwivajs/core";
import type { PendingRequest, RetryOptions } from "./types";

/** Guards accepted by `withResilience`. */
export interface RequestResilienceOptions {
  breaker?: CircuitBreaker;
  bulkhead?: Bulkhead;
}

type Run = <T>(task: () => Promise<T>) => Promise<T>;

function guarded(request: PendingRequest, run: Run): PendingRequest {
  const chain = (next: PendingRequest): PendingRequest => guarded(next, run);
  return {
    get: () => chain(request.get()),
    post: (body) => chain(request.post(body)),
    put: (body) => chain(request.put(body)),
    patch: (body) => chain(request.patch(body)),
    delete: (body) => chain(request.delete(body)),
    head: () => chain(request.head()),
    query: (body) => chain(request.query(body)),
    withHeaders: (headers) => chain(request.withHeaders(headers)),
    withToken: (token) => chain(request.withToken(token)),
    timeout: (ms) => chain(request.timeout(ms)),
    retry: (times: number, options?: RetryOptions) =>
      chain(request.retry(times, options)),
    throw: () => chain(request.throw()),
    json: <T>() => run(() => request.json<T>()),
    text: () => run(() => request.text()),
    raw: () => run(() => request.raw()),
  };
}

/** Run each terminal call through `breaker`. */
export function withBreaker(
  request: PendingRequest,
  breaker: CircuitBreaker
): PendingRequest {
  return guarded(request, <T>(task: () => Promise<T>) => breaker.execute(task));
}

/** Run each terminal call through `bulkhead`. */
export function withBulkhead(
  request: PendingRequest,
  bulkhead: Bulkhead
): PendingRequest {
  return guarded(request, <T>(task: () => Promise<T>) =>
    bulkhead.execute(task)
  );
}

/** Compose both guards: breaker outside, bulkhead inside. */
export function withResilience(
  request: PendingRequest,
  options: RequestResilienceOptions
): PendingRequest {
  return guarded(request, <T>(task: () => Promise<T>): Promise<T> => {
    const limited = (): Promise<T> =>
      options.bulkhead === undefined ? task() : options.bulkhead.execute(task);
    return options.breaker === undefined
      ? limited()
      : options.breaker.execute(limited);
  });
}
