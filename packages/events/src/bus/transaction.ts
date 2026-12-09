// After-commit hook — injected by the data/host layer so `@kwiva/events`
// never imports a SQL engine or depends on `@kwiva/data`. Without a hook,
// after-commit events and listeners dispatch immediately.

export type TransactionHook = (
  callback: () => void | Promise<void>
) => void | Promise<void>;

let transactionHook: TransactionHook | undefined;

/** Install (or clear, with `undefined`) the process-wide transaction hook. */
export function setTransactionHook(hook: TransactionHook | undefined): void {
  transactionHook = hook;
}

/** The installed hook, if any. */
export function getTransactionHook(): TransactionHook | undefined {
  return transactionHook;
}

/** Register `callback` for commit; `false` means no hook was installed. */
export function runAfterCommit(callback: () => void | Promise<void>): boolean {
  if (transactionHook === undefined) return false;
  void transactionHook(callback);
  return true;
}
