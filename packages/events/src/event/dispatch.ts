// Event dispatch — fan-out (`emit`) and first-response (`emitUntil`) over a
// registry snapshot, wrapping listener failures as typed framework errors.

import { KwivaError } from "@kwiva/core";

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
 * into rejections, so every handler runs even when an earlier one fails; the
 * first failure still surfaces, wrapped as a typed framework error.
 */
export async function dispatchAll<TData>(
  handlers: EventHandlerFn<TData>[],
  data: TData
): Promise<void> {
  try {
    await Promise.all(
      handlers.map((handler) => Promise.resolve().then(() => handler(data)))
    );
  } catch (err) {
    wrapFailure(err);
  }
}

/**
 * Run handlers in order until one resolves non-`undefined`; return that
 * response (or `undefined` when every handler is void). Aborts on the first
 * error (later handlers do not run).
 */
export async function dispatchUntil<TData>(
  handlers: EventHandlerFn<TData>[],
  data: TData
): Promise<unknown> {
  for (const handler of handlers) {
    let result: unknown;
    try {
      result = await handler(data);
    } catch (err) {
      wrapFailure(err);
    }
    if (result !== undefined) return result;
  }
  return undefined;
}
