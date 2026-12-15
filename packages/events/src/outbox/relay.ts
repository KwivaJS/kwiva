// Outbox relay: publish pending envelopes at least once.
//
// A relay pass reads due rows, delivers each, and marks it delivered. A crash
// between delivery and marking causes a duplicate on the next pass, never a
// loss. Two relays can process the same row concurrently; consumers dedupe
// with the inbox.

import type { EventEnvelope } from "../event/envelope";

import type { EventOutboxStore } from "./contracts";

export interface RelayOutboxOptions {
  readonly store: EventOutboxStore;
  /** Actual publication (for example, emitting to the bus or a remote sink). */
  readonly deliver: (envelope: EventEnvelope) => Promise<void>;
  readonly limit?: number;
  readonly now?: () => number;
  /** Attempts before a row is dead-lettered (default `5`). */
  readonly maxAttempts?: number;
  /** Delay before a retry, from the failed attempt count. */
  readonly retryDelay?: (attempts: number) => number;
  /** Observe a delivery error (the relay still records it). */
  readonly onError?: (envelope: EventEnvelope, error: unknown) => void;
}

export interface RelayOutboxResult {
  readonly delivered: number;
  readonly retried: number;
  readonly dead: number;
}

/** Default retry delay: 1s, 2s, 4s... capped at 60s. */
function defaultRetryDelay(attempts: number): number {
  return Math.min(1_000 * 2 ** (attempts - 1), 60_000);
}

/**
 * Run one relay pass. Rows that fail are rescheduled with backoff and
 * dead-lettered after `maxAttempts`.
 */
export async function relayOutbox(
  options: RelayOutboxOptions
): Promise<RelayOutboxResult> {
  const now = options.now ?? Date.now;
  const limit = options.limit ?? 100;
  const maxAttempts = options.maxAttempts ?? 5;
  const retryDelay = options.retryDelay ?? defaultRetryDelay;
  const rows = await options.store.pending(limit, now());
  const result = { delivered: 0, retried: 0, dead: 0 };

  for (const row of rows) {
    try {
      await options.deliver(row.envelope);
      await options.store.markDelivered(row.id);
      result.delivered += 1;
    } catch (error: unknown) {
      const attempts = row.attempts + 1;
      const message = error instanceof Error ? error.message : String(error);
      options.onError?.(row.envelope, error);
      if (attempts >= maxAttempts) {
        await options.store.markDead(row.id, message);
        result.dead += 1;
      } else {
        await options.store.markRetry(
          row.id,
          attempts,
          now() + retryDelay(attempts),
          message
        );
        result.retried += 1;
      }
    }
  }
  return result;
}
