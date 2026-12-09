// In-process retry loop for queued listeners without an injected driver.

import type { ListenerQueue } from "./queue-driver";

/** Run `handle` with fixed/exponential backoff, then surface the last error. */
export async function runWithRetry<T>(
  data: T,
  queue: ListenerQueue,
  handle: (data: T) => Promise<void>
): Promise<void> {
  if (queue.delayMs !== undefined && queue.delayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, queue.delayMs));
  }
  const tries = Math.max(1, queue.tries ?? 1);
  let attempt = 1;
  for (;;) {
    try {
      await handle(data);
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
}
