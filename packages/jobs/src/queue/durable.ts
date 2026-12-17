// Durable queue-engine view: lifecycle on top of the async `QueueEngine`.
//
// The base contract is already async and lease-based, so a durable driver
// (pg-boss) only adds connection lifecycle. `isDurableEngine` is the runtime
// capability guard; callers that only know `QueueEngine` keep working.

import type { QueueEngine } from "./engine";

/**
 * A queue engine with an explicit lifecycle.
 *
 * - `start()` connects and prepares queues; `health()` reports readiness;
 *   `stop()` releases connections. `health()` is false before `start()` and
 *   after `stop()`.
 * - Every inherited operation surfaces backend I/O failures through its
 *   returned promise; providers must not swallow them.
 */
export interface DurableQueueEngine extends QueueEngine {
  /** Connect and prepare queues (idempotent per provider's own policy). */
  start(): Promise<void>;
  /** Release connections; in-flight work is the provider's responsibility. */
  stop(): Promise<void>;
  /** True only while the engine is started and its backend is reachable. */
  health(): Promise<boolean>;
}

/** True when `engine` exposes the durable lifecycle surface. */
export function isDurableEngine(engine: unknown): engine is DurableQueueEngine {
  if (typeof engine !== "object" || engine === null) return false;
  const candidate = engine as Record<string, unknown>;
  const required = [
    "enqueue",
    "lease",
    "heartbeat",
    "ack",
    "fail",
    "due",
    "size",
    "clear",
    "has",
    "start",
    "stop",
    "health",
  ];
  return required.every((name) => typeof candidate[name] === "function");
}
