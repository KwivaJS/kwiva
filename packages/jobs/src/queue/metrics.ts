// Queue metrics — Horizon-style introspection surface (M6, B3).
//
// `queueMetrics()` snapshots the default (or given) engine plus every live
// worker: pending totals + per-queue breakdown, failed registry size, and
// aggregated processed/succeeded/in-flight counts. Supervisors and the
// future studio dashboard read this; it never mutates anything.

import { failedJobs } from "../failed/registry";
import type { WorkerStats } from "../worker/worker";
import { getDefaultEngine } from "./default";
import type { QueueEngine, QueuedJobRecord } from "./engine";

/** Point-in-time queue health. */
export interface QueueMetrics {
  /** Pending records across all queues. */
  readonly pending: number;
  /** Pending records by queue name. */
  readonly pendingByQueue: Record<string, number>;
  /** Terminally failed records (registry size). */
  readonly failed: number;
  /** Jobs processed by live workers (success + failure). */
  readonly processed: number;
  /** Jobs succeeded by live workers. */
  readonly succeeded: number;
  /** Jobs currently executing across live workers. */
  readonly inFlight: number;
  /** Live worker count. */
  readonly workers: number;
}

const liveWorkers = new Set<() => WorkerStats>();

/** Register a live worker's stats reader (called by `startWorker`). */
export function registerWorkerStats(read: () => WorkerStats): void {
  liveWorkers.add(read);
}

/** Unregister on `stop()`. */
export function unregisterWorkerStats(read: () => WorkerStats): void {
  liveWorkers.delete(read);
}

/** Snapshot queue health (engine + live workers + failed registry). */
export function queueMetrics(
  engine: QueueEngine = getDefaultEngine()
): QueueMetrics {
  const maybePending = (engine as Partial<{ pending(): QueuedJobRecord[] }>)
    .pending;
  const pendingByQueue: Record<string, number> = {};
  let pending = 0;
  if (typeof maybePending === "function") {
    for (const record of maybePending.call(engine)) {
      pending += 1;
      pendingByQueue[record.queue] = (pendingByQueue[record.queue] ?? 0) + 1;
    }
  } else {
    pending = engine.size();
  }
  let processed = 0;
  let succeeded = 0;
  let inFlight = 0;
  for (const read of liveWorkers) {
    const stats = read();
    processed += stats.processed;
    succeeded += stats.succeeded;
    inFlight += stats.inFlight;
  }
  return {
    pending,
    pendingByQueue,
    failed: failedJobs().length,
    processed,
    succeeded,
    inFlight,
    workers: liveWorkers.size,
  };
}
