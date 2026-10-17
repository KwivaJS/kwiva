// Batch registry — ids, counts, cancellation (M6, B2).
//
// `dispatchBatch` creates a record per batch; `cancelBatch(id)` marks it so
// not-yet-started members skip and `skipIfBatchCancelled()` members throw
// `BatchCancelledError` mid-flight. The cancelled-ids set in `batch-state`
// stays the single source of truth for middleware; this registry adds the
// counts and handles runners and supervisors read.

import {
  clearBatchCancelled,
  isBatchCancelled,
  markBatchCancelled,
} from "./batch-state";

/** Live counts for one batch. */
export interface BatchRecord {
  readonly id: string;
  readonly total: number;
  pending: number;
  completed: number;
  failed: number;
  skipped: number;
  readonly createdAt: number;
}

/** Snapshot of a batch's progress. */
export interface BatchProgress {
  readonly id: string;
  readonly total: number;
  readonly pending: number;
  readonly completed: number;
  readonly failed: number;
  readonly skipped: number;
  readonly cancelled: boolean;
}

const records = new Map<string, BatchRecord>();

/** Create a record for a batch of `total` members. */
export function createBatchRecord(
  total: number,
  now: number = Date.now()
): BatchRecord {
  const record: BatchRecord = {
    id: crypto.randomUUID(),
    total,
    pending: total,
    completed: 0,
    failed: 0,
    skipped: 0,
    createdAt: now,
  };
  records.set(record.id, record);
  return record;
}

/** Look up a record (undefined for unknown ids). */
export function getBatchRecord(id: string): BatchRecord | undefined {
  return records.get(id);
}

/**
 * Cancel a batch: future members skip, `skipIfBatchCancelled()` members
 * abort mid-flight. Returns false for unknown ids.
 */
export function cancelBatch(id: string): boolean {
  if (!records.has(id)) return false;
  markBatchCancelled(id);
  return true;
}

/** True when the batch was cancelled (or unknown ids → false). */
export function isBatchRecordCancelled(id: string): boolean {
  return records.has(id) && isBatchCancelled(id);
}

/** Progress snapshot (undefined for unknown ids). */
export function batchProgress(id: string): BatchProgress | undefined {
  const record = records.get(id);
  if (record === undefined) return undefined;
  return {
    id: record.id,
    total: record.total,
    pending: record.pending,
    completed: record.completed,
    failed: record.failed,
    skipped: record.skipped,
    cancelled: isBatchCancelled(record.id),
  };
}

/** Remove a record and its cancellation mark (tests; batches are ephemeral). */
export function clearBatchRecord(id: string): void {
  records.delete(id);
  clearBatchCancelled(id);
}

/** Drop every record and mark (tests). */
export function clearBatchRecords(): void {
  records.clear();
  clearBatchCancelled();
}
