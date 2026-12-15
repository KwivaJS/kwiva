// Queue metrics — Horizon-style introspection surface (M6, B3).
//
// `queueMetrics()` is the synchronous snapshot for engines that expose
// pending-record introspection (the memory driver); `queueMetricsAsync()`
// awaits the async `QueueEngine.size()` contract for durable drivers.
// Supervisors and the future studio dashboard read these; they never mutate.

import { failedJobs } from "../failed/registry";
import type { WorkerStats } from "../worker/worker";
import { getDefaultEngine } from "./default";
import { isDurableEngine } from "./durable";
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

function workerTotals(): Pick<
  QueueMetrics,
  "processed" | "succeeded" | "inFlight" | "workers"
> {
  let processed = 0;
  let succeeded = 0;
  let inFlight = 0;
  for (const read of liveWorkers) {
    const stats = read();
    processed += stats.processed;
    succeeded += stats.succeeded;
    inFlight += stats.inFlight;
  }
  return { processed, succeeded, inFlight, workers: liveWorkers.size };
}

function snapshot(
  pending: number,
  pendingByQueue: Record<string, number>
): QueueMetrics {
  return {
    pending,
    pendingByQueue,
    failed: failedJobs().length,
    ...workerTotals(),
  };
}

/**
 * Synchronous snapshot: uses an engine's pending introspection when it has
 * one (memory driver). Async engines report 0 pending here; use
 * `queueMetricsAsync` for those.
 */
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
  }
  return snapshot(pending, pendingByQueue);
}

/** Awaited snapshot for any engine implementing the async contract. */
export async function queueMetricsAsync(
  engine: QueueEngine = getDefaultEngine()
): Promise<QueueMetrics> {
  const maybePending = (engine as Partial<{ pending(): QueuedJobRecord[] }>)
    .pending;
  if (typeof maybePending === "function") {
    const records = maybePending.call(engine);
    const pendingByQueue: Record<string, number> = {};
    for (const record of records) {
      pendingByQueue[record.queue] = (pendingByQueue[record.queue] ?? 0) + 1;
    }
    return snapshot(records.length, pendingByQueue);
  }
  return snapshot(await engine.size(), {});
}

/** One health snapshot for operators and health endpoints. */
export interface QueueHealth {
  readonly backend: "memory" | "durable";
  /** Durable backend reachable; always true for the memory engine. */
  readonly reachable: boolean;
  readonly pending: number;
  readonly failed: number;
  readonly inFlight: number;
  readonly workers: number;
}

/**
 * Probe the queue backend and combine it with live counters. An unreachable
 * durable backend is reported as `reachable: false`, never thrown.
 */
export async function queueHealth(
  engine: QueueEngine = getDefaultEngine()
): Promise<QueueHealth> {
  const metrics = await queueMetricsAsync(engine);
  const base = {
    pending: metrics.pending,
    failed: metrics.failed,
    inFlight: metrics.inFlight,
    workers: metrics.workers,
  };
  if (!isDurableEngine(engine)) {
    return { backend: "memory", reachable: true, ...base };
  }
  let reachable = false;
  try {
    reachable = await engine.health();
  } catch {
    reachable = false;
  }
  return { backend: "durable", reachable, ...base };
}
