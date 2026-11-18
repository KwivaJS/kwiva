// Batch cancellation state — the cancelled-ids set (M6, B1).
//
// `skipIfBatchCancelled()` reads this; the full `BatchRegistry` (B2,
// `registry.ts`) marks ids here so middleware and runners share one source
// of truth. Kept separate so middleware never imports the registry.

const cancelled = new Set<string>();

/** Mark a batch cancelled (idempotent). */
export function markBatchCancelled(batchId: string): void {
  cancelled.add(batchId);
}

/** True when the batch was cancelled. */
export function isBatchCancelled(batchId: string): boolean {
  return cancelled.has(batchId);
}

/** Clear cancellation marks (single id or all; tests). */
export function clearBatchCancelled(batchId?: string): void {
  if (batchId === undefined) cancelled.clear();
  else cancelled.delete(batchId);
}
