// Durable queue-engine contract — additive to the synchronous `QueueEngine`.
//
// `QueueEngine` is deliberately unchanged: dispatch, the worker and the
// in-memory driver are synchronous. A provider that persists to an external
// backend can *also* opt into this interface to express lifecycle, leases and
// crash recovery. Nothing here requires a consumer migration; callers that
// only know `QueueEngine` keep working untouched.
//
// `DurableQueueEngine extends QueueEngine` so one object satisfies both views.
// The async `fail(id, error): Promise<void>` is assignable to the synchronous
// `fail(id, error): void` (TypeScript void-return rule), which is what makes
// the extension sound. Legacy call sites still fire-and-forget that call
// until a durable-aware worker adopts the returned promise.

import type { QueueEngine, QueuedJobRecord } from "./engine";

/**
 * Optional durable capabilities for a queue provider.
 *
 * Lifecycle:
 * - `start()` connects and prepares the backend; `health()` reports readiness;
 *   `stop()` releases connections. `health()` is false before `start()` and
 *   after `stop()`.
 *
 * Leases (crash recovery):
 * - `lease(queue, limit, leaseMs)` claims up to `limit` runnable jobs and
 *   returns the records. A claimed job is hidden from other consumers until
 *   the lease expires (`leaseMs`), so a worker that dies mid-job does not
 *   strand it forever.
 * - `complete(id)` acknowledges a successful claim (no redelivery).
 * - `retry(id, delayMs)` puts a claim back for later, advancing its attempt.
 * - `release(id)` puts a claim back immediately (`delayMs === 0` retry).
 * - `fail(id, error)` acknowledges a terminal failure.
 *
 * Every method is async and surfaces I/O failures through its returned
 * promise; providers must not swallow backend errors. Implementations must
 * also satisfy the synchronous `QueueEngine` surface for existing callers.
 */
export interface DurableQueueEngine extends QueueEngine {
  /** Connect and prepare queues (idempotent per provider's own policy). */
  start(): Promise<void>;
  /** Release connections; in-flight work is the provider's responsibility. */
  stop(): Promise<void>;
  /** True only while the engine is started and its backend is reachable. */
  health(): Promise<boolean>;
  /** Claim up to `limit` jobs from `queue`, hidden for `leaseMs` ms. */
  lease(
    queue: string,
    limit: number,
    leaseMs: number
  ): Promise<QueuedJobRecord[]>;
  /** Acknowledge a claimed job after success. */
  complete(id: string): Promise<void>;
  /** Requeue a claimed job after `delayMs`, incrementing its attempt. */
  retry(id: string, delayMs: number): Promise<void>;
  /** Acknowledge a claimed job after terminal failure. */
  fail(id: string, error: unknown): Promise<void>;
  /** Requeue a claimed job immediately (a zero-delay retry). */
  release(id: string): Promise<void>;
}

/** True when `engine` exposes the full durable capability surface. */
export function isDurableEngine(engine: unknown): engine is DurableQueueEngine {
  if (typeof engine !== "object" || engine === null) return false;
  const candidate = engine as Record<string, unknown>;
  return (
    typeof candidate.start === "function" &&
    typeof candidate.stop === "function" &&
    typeof candidate.health === "function" &&
    typeof candidate.lease === "function" &&
    typeof candidate.complete === "function" &&
    typeof candidate.retry === "function" &&
    typeof candidate.fail === "function" &&
    typeof candidate.release === "function"
  );
}
