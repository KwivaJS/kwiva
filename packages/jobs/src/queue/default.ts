// Default engine + connection priorities (M6, app wiring).

import { createMemoryQueue } from "./engine";
import type { QueueEngine } from "./engine";

let defaultEngine: QueueEngine = createMemoryQueue();

/** The engine `dispatch` and workers use when none is passed explicitly. */
export function getDefaultEngine(): QueueEngine {
  return defaultEngine;
}

/** Swap the default engine (boot/tests). */
export function setDefaultEngine(engine: QueueEngine): void {
  defaultEngine = engine;
}

/** Restore a fresh memory engine (tests). */
export function resetDefaultEngine(): void {
  defaultEngine = createMemoryQueue();
}

// ---------------------------------------------------------------------------
// Connection priorities (JobsConfig.connections → per-queue drain priority)
// ---------------------------------------------------------------------------

let connectionPriorities: Record<string, number> = {};

/**
 * Set per-queue drain priorities (boot wires `JobsConfig.connections` here).
 * `dispatch` falls back to these when neither the call nor the job sets a
 * priority; `due()` drains higher priorities first.
 */
export function setConnectionPriorities(map: Record<string, number>): void {
  connectionPriorities = { ...map };
}

/** Drain priority for `queue` (default `0`). */
export function getConnectionPriority(queue: string): number {
  return connectionPriorities[queue] ?? 0;
}

/** Reset connection priorities (tests). */
export function resetConnectionPriorities(): void {
  connectionPriorities = {};
}
