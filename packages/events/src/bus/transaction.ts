// After-commit hook — an optional host override so `@kwivajs/events` never
// imports a SQL engine or depends on `@kwivajs/data`. Without a hook, delivery
// uses `@kwivajs/core`'s transaction scope: deferred to commit inside a
// transaction, immediate outside one. This is what makes `afterCommit` honest
// even when no host installs a hook.
//
// The bus owns its hook instance (`EventBus.installTransactionHook`); the
// module-level `setTransactionHook` remains as a deprecated process default so
// existing hosts keep working. A bus-local hook always wins over the default.

import { currentTransactionId, onTransactionCommit } from "@kwivajs/core";

export type TransactionHook = (
  callback: () => void | Promise<void>
) => void | Promise<void>;

let defaultHook: TransactionHook | undefined;

/**
 * Install (or clear, with `undefined`) the process-wide transaction hook.
 * @deprecated Install the hook on the app's bus instead
 * (`createEventBus({ transactionHook })` or `bus.installTransactionHook`).
 */
export function setTransactionHook(hook: TransactionHook | undefined): void {
  defaultHook = hook;
}

/**
 * The installed process-wide hook, if any.
 * @deprecated Read the bus-local hook (`EventBus.transactionHook`) instead.
 */
export function getTransactionHook(): TransactionHook | undefined {
  return defaultHook;
}

/**
 * Register `callback` for commit when a hook or an open transaction exists.
 * Returns `false` when neither is present: the caller should deliver now and
 * await the result. A hook (bus-local or process default) always wins over
 * core's transaction scope.
 */
export function runAfterCommit(
  callback: () => void | Promise<void>,
  hook?: TransactionHook
): boolean {
  const installed = hook ?? defaultHook;
  if (installed !== undefined) {
    void installed(callback);
    return true;
  }
  if (currentTransactionId() === undefined) return false;
  onTransactionCommit(callback);
  return true;
}
