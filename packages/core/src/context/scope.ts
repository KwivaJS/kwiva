// Composite runtime scope (Wave 1 kernel).
//
// One request is one AsyncLocalStorage entry, not one per concern: the app,
// request, tenant, auth and transaction live on a single immutable record.
// Nested operations (tenant change, transaction, auth) derive a new record and
// re-enter the SAME AsyncLocalStorage, keeping one async-context chain.
//
// This is additive to the per-concern `*-als.ts` modules; Wave 2 switches the
// request pipeline over. Every scope record is frozen per entry: extensions
// create a new record instead of mutating the outer one.

import { KwivaError } from "../errors/errors";

import type { AuthScope } from "./auth-als";
import { createAsyncLocalStorage } from "./async-storage";
import type { AppContext } from "./context";
import type { TransactionScope } from "./transaction-als";

/** Everything ambient for one request/task, carried in one ALS entry. */
export interface RuntimeScope {
  readonly app: AppContext;
  readonly request?: Request;
  /** Resolved tenant routing id (slug / tenant id). */
  readonly tenant?: string;
  readonly auth?: AuthScope;
  readonly transaction?: TransactionScope;
}

const storage = createAsyncLocalStorage<RuntimeScope>();

/**
 * Run `fn` with `scope` as the ambient runtime scope. The record is copied and
 * frozen so a caller cannot keep a handle and mutate an active scope.
 */
export function runWithScope<T>(scope: RuntimeScope, fn: () => T): T {
  return storage.run(Object.freeze({ ...scope }), fn);
}

/** The ambient runtime scope, or undefined outside one. */
export function currentScope(): RuntimeScope | undefined {
  return storage.getStore();
}

/**
 * Derive a scope from the current (or supplied) one, overriding fields.
 * Throws when there is no base scope to derive from.
 */
export function deriveScope(
  overrides: Partial<RuntimeScope>,
  from?: RuntimeScope
): RuntimeScope {
  const base = from ?? storage.getStore();
  if (base === undefined) {
    throw new KwivaError(
      "INTERNAL",
      "deriveScope() requires an active runtime scope or an explicit base"
    );
  }
  return Object.freeze({ ...base, ...overrides });
}
