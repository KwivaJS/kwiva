// Event dispatch — fan-out (`emit`) and first-response (`emitUntil`) over a
// registry snapshot, wrapping listener failures as typed framework errors.

import { KwivaError } from "@kwivajs/core";

import type { EventEnvelope } from "./envelope";
import type { EventHandlerFn } from "./subscribers";

/** Re-throw typed framework errors unmodified; wrap anything else. */
export function wrapFailure(err: unknown): never {
  if (err instanceof KwivaError) throw err;
  throw new KwivaError("INTERNAL", "Event listener failed", {
    cause: err,
  });
}

/**
 * Run every handler concurrently. Deferred invocation normalizes sync throws
 * into rejections, so every handler runs even when an earlier one fails.
 * Every failure is reported: a single failure surfaces as before; multiple
 * failures surface as one typed error whose `cause` is an `AggregateError`.
 */
export async function dispatchAll<TData>(
  handlers: EventHandlerFn<TData>[],
  data: TData,
  envelope?: EventEnvelope<TData & Record<string, unknown>>
): Promise<void> {
  const settled = await Promise.allSettled(
    handlers.map((handler) =>
      Promise.resolve().then(() => handler(data, envelope))
    )
  );
  const failures = settled.flatMap((result) =>
    result.status === "rejected" ? [result.reason as unknown] : []
  );
  if (failures.length === 0) return;
  if (failures.length === 1) wrapFailure(failures[0]);
  throw new KwivaError(
    "INTERNAL",
    `Event listener failures (${String(failures.length)})`,
    { cause: new AggregateError(failures, "Event listener failures") }
  );
}

/**
 * Run handlers in order until one resolves non-`undefined`; return that
 * response (or `undefined` when every handler is void). Aborts on the first
 * error (later handlers do not run).
 */
export async function dispatchUntil<TData>(
  handlers: EventHandlerFn<TData>[],
  data: TData,
  envelope?: EventEnvelope<TData & Record<string, unknown>>
): Promise<unknown> {
  for (const handler of handlers) {
    let result: unknown;
    try {
      result = await handler(data, envelope);
    } catch (err) {
      wrapFailure(err);
    }
    if (result !== undefined) return result;
  }
  return undefined;
}
