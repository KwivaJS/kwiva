// Request-scoped background work (`ctx.waitUntil`) tracking. Kept apart from
// context construction so the engine context and the handle-phase adapter
// share one registry and graceful shutdown drains everything.

import type { Logger } from "@kwivajs/core";

const pendingByCtx = new WeakMap<object, Set<Promise<unknown>>>();
/** Every pending waitUntil task across requests (for coordinated shutdown). */
const allPending = new Set<Promise<unknown>>();

/**
 * Track a background promise for `ctx` so `drainWaitUntil`/`drainAllWaitUntil`
 * (graceful shutdown) can await it.
 */
export function trackWaitUntil(
  ctx: object,
  promise: Promise<unknown>,
  logger?: Logger
): void {
  let pending = pendingByCtx.get(ctx);
  if (pending === undefined) {
    pending = new Set();
    pendingByCtx.set(ctx, pending);
  }
  pending.add(promise);
  allPending.add(promise);
  void promise
    .catch((error: unknown) => {
      logger?.error("waitUntil task failed", {
        error: error instanceof Error ? error.message : String(error),
      });
    })
    .finally(() => {
      pending?.delete(promise);
      allPending.delete(promise);
    });
}

/** Drain pending `waitUntil` tasks for one request context. */
export async function drainWaitUntil(ctx: object): Promise<void> {
  const pending = pendingByCtx.get(ctx);
  if (pending === undefined) return;
  await Promise.allSettled(pending);
}

/** Drain every pending waitUntil task in the process (graceful shutdown). */
export async function drainAllWaitUntil(): Promise<void> {
  if (allPending.size === 0) return;
  await Promise.allSettled([...allPending]);
}
