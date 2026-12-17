// Ambient transaction scope — commit/rollback hooks without globals
// (M6, B2).
//
// `runInTransaction` establishes the scope for the dynamic extent of `fn`.
// `onTransactionCommit(cb)` / `onTransactionRollback(cb)` register callbacks
// into the current scope; `@kwivajs/data`'s `transaction()` establishes the
// scope and flushes it on commit/rollback. Outside any transaction,
// commit callbacks run immediately (Laravel `afterCommit` semantics:
// dispatching with `afterCommit` and no open transaction enqueues at once)
// while rollback callbacks are dropped.

import { createAsyncLocalStorage } from "./async-storage";

/** One transaction scope: id + registered callbacks. */
export interface TransactionScope {
  readonly id: string;
  readonly commits: Array<() => unknown | Promise<unknown>>;
  readonly rollbacks: Array<() => unknown | Promise<unknown>>;
}

const storage = createAsyncLocalStorage<TransactionScope>();

/** Run `fn` inside a fresh transaction scope. */
export function runInTransaction<T>(id: string, fn: () => T): T {
  return storage.run({ id, commits: [], rollbacks: [] }, fn);
}

/** The ambient transaction scope, or undefined outside one. */
export function currentTransaction(): TransactionScope | undefined {
  return storage.getStore();
}

/** The ambient transaction id, or undefined outside one. */
export function currentTransactionId(): string | undefined {
  return storage.getStore()?.id;
}

/**
 * Run `cb` when the ambient transaction commits — immediately when no
 * transaction is open.
 */
export function onTransactionCommit(
  cb: () => unknown | Promise<unknown>
): void {
  const scope = storage.getStore();
  if (scope === undefined) {
    void cb();
    return;
  }
  scope.commits.push(cb);
}

/** Run `cb` when the ambient transaction rolls back (dropped if none). */
export function onTransactionRollback(
  cb: () => unknown | Promise<unknown>
): void {
  storage.getStore()?.rollbacks.push(cb);
}

/** Sink for flush-time callback failures (wired to the logger by callers). */
export type TransactionFlushError = (
  error: unknown,
  phase: "commit" | "rollback"
) => void;

/**
 * Run every registered commit callback (data calls this after the driver
 * commits). Failures go to `onError`; every callback still runs.
 */
export async function flushTransactionCommit(
  onError?: TransactionFlushError
): Promise<void> {
  const scope = storage.getStore();
  if (scope === undefined) return;
  for (const cb of scope.commits) {
    try {
      await cb();
    } catch (error: unknown) {
      onError?.(error, "commit");
    }
  }
  scope.commits.length = 0;
  scope.rollbacks.length = 0;
}

/**
 * Run every registered rollback callback (data calls this when the driver
 * throws). Failures go to `onError`; every callback still runs.
 */
export async function flushTransactionRollback(
  onError?: TransactionFlushError
): Promise<void> {
  const scope = storage.getStore();
  if (scope === undefined) return;
  for (const cb of scope.rollbacks) {
    try {
      await cb();
    } catch (error: unknown) {
      onError?.(error, "rollback");
    }
  }
  scope.commits.length = 0;
  scope.rollbacks.length = 0;
}
