// Timeout middleware: race the downstream chain against a deadline. The
// timer is always cleared, and a settlement that lands after the deadline is
// absorbed so a request that already answered 504 cannot turn into an
// unhandled rejection later.

import { defineMiddleware, type Middleware } from "./define-middleware";

export interface TimeoutOptions {
  /** Status used by the timeout response (default 504). */
  status?: number;
  /** Body used by the timeout response. */
  message?: string;
}

const TIMED_OUT = Symbol("kwiva.timeout");

type Outcome = { timedOut: false; value: unknown } | { timedOut: true };

/** Define a request-timeout middleware. */
export function timeout(ms: number, options: TimeoutOptions = {}): Middleware {
  const status = options.status ?? 504;
  return defineMiddleware(async (_ctx, next) => {
    const work = Promise.resolve(next());
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<typeof TIMED_OUT>((resolve) => {
      timer = setTimeout(() => resolve(TIMED_OUT), ms);
    });
    // The race already observes `work`, but an explicit handler documents
    // (and guarantees) that a late rejection is not left unhandled.
    void work.catch(() => undefined);
    try {
      const outcome: Outcome = await Promise.race([
        work.then((value) => ({ timedOut: false as const, value })),
        deadline.then(() => ({ timedOut: true as const })),
      ]);
      if (outcome.timedOut) {
        return new Response(options.message ?? "Request Timeout", {
          status,
          headers: { "content-type": "text/plain; charset=utf-8" },
        });
      }
      return outcome.value;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  });
}
