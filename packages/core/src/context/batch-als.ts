// Ambient batch scope — inline batch identity without globals (M6, B1).
//
// `dispatchBatch` wraps each member's execution in `runWithBatch`, so
// `skipIfBatchCancelled()` middleware and job code can see their batch via
// `currentBatchId()` — without threading ids through every call. Lexically
// scoped (like the auth scope), not global state.

import { createAsyncLocalStorage } from "./async-storage";

/** Identity visible to batch-aware checks. */
export interface BatchScope {
  batchId: string;
}

const storage = createAsyncLocalStorage<BatchScope>();

/** Run `fn` with `scope` visible to `currentBatchId()` (sync or async). */
export function runWithBatch<T>(scope: BatchScope, fn: () => T): T {
  return storage.run(scope, fn);
}

/** The ambient batch id, or undefined outside a batch member. */
export function currentBatchId(): string | undefined {
  return storage.getStore()?.batchId;
}
