// Job control-flow errors (M6, B1).
//
// Control flow uses errors: `JobReleaseError` re-schedules the attempt after
// `delayMs` WITHOUT consuming a try (bounded by `tries` total releases);
// `BatchCancelledError` propagates through `executeWithRetry` untouched so
// batch runners can mark the member skipped instead of failed.

/**
 * Re-schedule this attempt after `delayMs` without consuming a try.
 * Thrown by middleware (throttle/overlap contention); `executeWithRetry`
 * sleeps and reruns the same attempt (bounded by `tries` releases).
 */
export class JobReleaseError extends Error {
  readonly delayMs: number;

  constructor(delayMs: number, message?: string) {
    super(message ?? `job released for ${String(delayMs)}ms`);
    this.name = "JobReleaseError";
    this.delayMs = delayMs;
  }
}

/**
 * Skip this member — the enclosing batch was cancelled. Propagates through
 * `executeWithRetry` (no retry, no failure accounting); batch runners catch
 * it and mark the member skipped.
 */
export class BatchCancelledError extends Error {
  readonly batchId: string;

  constructor(batchId: string) {
    super(`batch ${batchId} was cancelled`);
    this.name = "BatchCancelledError";
    this.batchId = batchId;
  }
}
