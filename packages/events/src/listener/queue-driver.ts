// Listener queue contract — the queue backend is injected by the host so
// `@kwivajs/events` never depends on `@kwivajs/jobs`. The driver receives the full
// job envelope plus the shared retry policy; durable execution (retries,
// leases, scheduling) belongs to the jobs runtime.
//
// Without a driver a queued listener still runs in-process after the response,
// but only once: retries and durability require the driver.

import { type RetryPolicy } from "@kwivajs/core";

import type { EventEnvelope } from "../event/envelope";

/** Deferred-delivery metadata for one listener. */
export interface ListenerQueue {
  /** Delivery attempts before giving up. */
  tries?: number;
  /** Delay strategy between attempts. */
  backoff?: "fixed" | "exponential";
  /** Base delay between attempts, in milliseconds. */
  delayMs?: number;
  /** Cap for computed delays, in milliseconds. */
  maxDelayMs?: number;
  /** Randomize computed delays. */
  jitter?: boolean;
  /** Queue name passed to the injected driver. */
  queue?: string;
  /** Connection name passed to the injected driver. */
  connection?: string;
  /** Ask the driver to deduplicate in-flight jobs. */
  unique?: boolean;
}

/** What the injected driver receives for one queued listener delivery. */
export interface QueuedListenerJob {
  readonly name: string;
  readonly eventName: string;
  readonly payload: Record<string, unknown>;
  /** Envelope of the emission (identity, version, metadata), when available. */
  readonly envelope?: EventEnvelope;
  readonly queue: ListenerQueue;
  readonly attempt: number;
  /** Shared retry policy derived from `queue` (jobs owns execution). */
  readonly retry: RetryPolicy;
  /** Delay before a 1-based attempt, computed by core's `retryDelay`. */
  delayFor(attempt: number): number;
  /** Local execution handle (used by in-process drivers and tests). */
  run(): Promise<void>;
}

export type ListenerQueueDriver = (
  job: QueuedListenerJob
) => void | Promise<void>;

/** Normalize listener queue metadata into the shared retry policy. */
export function listenerRetryPolicy(queue: ListenerQueue): RetryPolicy {
  return {
    maxAttempts: Math.max(1, queue.tries ?? 1),
    delayMs: queue.delayMs ?? 1_000,
    backoff: queue.backoff ?? "exponential",
    maxDelayMs: queue.maxDelayMs,
    jitter: queue.jitter ?? false,
  };
}

let driver: ListenerQueueDriver | undefined;

/** Install or clear the process-wide listener queue driver. */
export function setListenerQueueDriver(next?: ListenerQueueDriver): void {
  driver = next;
}

/** The installed driver, if any. */
export function getListenerQueueDriver(): ListenerQueueDriver | undefined {
  return driver;
}
