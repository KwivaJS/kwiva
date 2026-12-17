// Ambient app-context scope — Laravel's container ergonomics without globals.
//
// `runWithContext` establishes the app kernel for the dynamic extent of `fn`
// (including async continuations created inside it). `loadService()` reads it
// through `currentContext()` when no explicit source is passed. Scope is
// lexical: nested scopes restore the outer context, and nothing leaks after
// the call returns.

import { createAsyncLocalStorage } from "./async-storage";

import type { AppContext, ServiceBag } from "./context";

const storage = createAsyncLocalStorage<AppContext>();

/** Run `fn` with `context` visible to `currentContext()` / `loadService()`. */
export function runWithContext<S extends ServiceBag, T>(
  context: AppContext<S>,
  fn: () => T
): T {
  return storage.run(context, fn);
}

/** The ambient app context, or undefined when no scope is active. */
export function currentContext<S extends ServiceBag = ServiceBag>():
  AppContext<S> | undefined {
  return storage.getStore() as AppContext<S> | undefined;
}

/** True when a context scope is active (cheap guard for debug output). */
export function hasContextScope(): boolean {
  return storage.getStore() !== undefined;
}
