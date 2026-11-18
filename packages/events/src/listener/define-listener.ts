// defineListener — named listener units for domain events (Laravel's
// listener classes + `ShouldQueue`, Kwiva-idiomatic).
//
// The `const` declaration IS the listener identity: `defineListener` takes no
// string name argument, and by convention the const name ends with `Listener`.
// Defining a listener auto-subscribes it to its event (Laravel discovery);
// `unsubscribe` detaches it. `shouldHandle` gates delivery per payload,
// `failed` observes handle failures (which still surface from `emit`).
// `queue` defers delivery to the after-response scope (tries/backoff/delay)
// without changing the signature.

import { afterResponse } from "@kwiva/core";

import type { EventHandler, KwivaEvent } from "../event/define-event";

/** Deferred-delivery metadata, honored by the future M6 dispatcher. */
export interface ListenerQueue {
  /** Delivery attempts before giving up. */
  tries?: number;
  /** Delay strategy between attempts. */
  backoff?: "fixed" | "exponential";
  /** Defer delivery by this many milliseconds. */
  delayMs?: number;
}

/** Options accepted by `defineListener`. */
export interface DefineListenerOptions<T extends Record<string, unknown>> {
  /** The event this listener handles (auto-subscribed on define). */
  on: KwivaEvent<T>;
  /** Handle one emitted payload. */
  handle: EventHandler<T>;
  /** Observe a handle failure (still surfaces from `emit`). */
  failed?: (data: T, error: unknown) => void | Promise<void>;
  /** Gate delivery per payload (`false` skips `handle`). */
  shouldHandle?: (data: T) => boolean | Promise<boolean>;
  /**
   * Queue this listener: delivery is deferred to the current response scope
   * (HTTP) or the next microtask, with optional retries/backoff.
   */
  queue?: ListenerQueue;
}

/** A listener declared by `defineListener`. */
export interface KwivaListener<T extends Record<string, unknown>> {
  /** The subscribed event (const identity). */
  readonly event: KwivaEvent<T>;
  /** The recorded queue metadata, if configured. */
  readonly queue: ListenerQueue | undefined;
  /** The subscribed pipeline (gate → handle → failed). */
  run(data: T): Promise<void>;
  /** Detach from the event. */
  unsubscribe(): void;
}

/** Declare a listener. The const name (ending in `Listener`) is its identity. */
export function defineListener<T extends Record<string, unknown>>(
  options: DefineListenerOptions<T>
): KwivaListener<T> {
  const run = async (data: T): Promise<void> => {
    if (options.shouldHandle !== undefined) {
      const gated = await options.shouldHandle(data);
      if (!gated) return;
    }
    try {
      await options.handle(data);
    } catch (err) {
      if (options.failed !== undefined) await options.failed(data, err);
      throw err;
    }
  };
  const deliver = (data: T): Promise<void> | void => {
    const queue = options.queue;
    if (queue === undefined) return run(data);
    const tries = Math.max(1, queue.tries ?? 1);
    afterResponse(async () => {
      if (queue.delayMs !== undefined && queue.delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, queue.delayMs));
      }
      let attempt = 1;
      for (;;) {
        try {
          await run(data);
          return;
        } catch (error) {
          if (attempt >= tries) throw error;
          const base = 100 * 2 ** (attempt - 1);
          const delay =
            queue.backoff === "exponential" ? Math.min(base, 5_000) : base;
          await new Promise((resolve) => setTimeout(resolve, delay));
          attempt += 1;
        }
      }
    });
  };
  const unsubscribe = options.on.on("listener", deliver);
  return {
    event: options.on,
    queue: options.queue,
    run,
    unsubscribe,
  };
}
